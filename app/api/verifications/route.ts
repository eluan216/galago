import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createVerification,
  getVerificationPrice,
  isLocalMockFallback,
  isTextVerifiedMockMode,
  listServices,
  TextVerifiedError,
  type ReservationCapability,
} from "@/lib/textverified";
import {
  maxProviderPriceUsd,
  quoteVerificationPrice,
} from "@/lib/verification-pricing";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SERVICE_NAME_PATTERN = /^[A-Za-z0-9 _./-]{2,100}$/;

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return apiError(401, "Unauthorized");
    }

    const rl = rateLimit(
      `verifications_list:${clientKey(request, user.id)}`,
      30,
      60_000
    );
    if (!rl.ok) {
      return apiError(429, "Too many requests");
    }

    const { data, error } = await supabase
      .from("number_verifications")
      .select(
        "id, provider_verification_id, is_mock, service_name, service_label, capability, phone_number, never_refundable, customer_usd, charge_kobo, held_kobo, status, provider_state, sms_code, sms_content, sms_from, sms_received_at, provider_error, expires_at, created_at"
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) {
      logServerError("verifications/list", error);
      return apiError(500, "Could not load verification history.");
    }

    return NextResponse.json({
      verifications: data ?? [],
      mockMode: isTextVerifiedMockMode(),
      localMock: isLocalMockFallback(),
    });
  } catch (err) {
    logServerError("verifications/list", err);
    return apiError(500, "Could not load verification history.");
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return apiError(401, "Unauthorized");
    }

    const rl = rateLimit(
      `verifications_create:${clientKey(request, user.id)}`,
      10,
      60_000
    );
    if (!rl.ok) {
      return apiError(429, "Too many requests. Wait a moment and try again.");
    }

    const idempotencyKey = (
      request.headers.get("idempotency-key") || ""
    ).trim();
    if (!UUID_PATTERN.test(idempotencyKey)) {
      return apiError(400, "A valid Idempotency-Key UUID header is required.");
    }

    const body = (await request.json().catch(() => null)) as {
      serviceName?: unknown;
      capability?: unknown;
    } | null;

    const serviceName =
      typeof body?.serviceName === "string" ? body.serviceName.trim() : "";
    if (!SERVICE_NAME_PATTERN.test(serviceName)) {
      return apiError(400, "Choose a valid US verification service.");
    }

    const rawCap =
      typeof body?.capability === "string" ? body.capability.trim() : "sms";
    const capability: ReservationCapability =
      rawCap === "voice" || rawCap === "smsAndVoiceCombo" ? rawCap : "sms";

    const mockMode = isTextVerifiedMockMode();

    // Look up service metadata (refundability + label) and live/mock price
    const [services, priceSnap] = await Promise.all([
      listServices({ numberType: "mobile", reservationType: "verification" }),
      getVerificationPrice({ serviceName, capability }),
    ]);

    const matchedService = services.find(
      (s) => s.serviceName.toLowerCase() === serviceName.toLowerCase()
    );
    const neverRefundable =
      matchedService?.refundability === "neverRefundable";
    const serviceLabel =
      matchedService?.label ||
      serviceName
        .replace(/[_-]+/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());

    const quote = await quoteVerificationPrice(priceSnap.price);
    if (!quote) {
      return apiError(502, "Could not calculate verification price right now.");
    }

    const admin = createAdminClient();

    // 1. Atomically hold funds in user's NGN wallet
    const { data: holdData, error: holdErr } = await admin.rpc(
      "verification_hold_funds",
      {
        p_user_id: user.id,
        p_idempotency_key: idempotencyKey,
        p_service_name: matchedService?.serviceName ?? serviceName,
        p_service_label: serviceLabel,
        p_capability: capability,
        p_never_refundable: neverRefundable,
        p_is_mock: mockMode,
        p_provider_cost_usd: quote.providerCostUsd,
        p_customer_usd: quote.customerUsd,
        p_fx_rate_ngn_per_usd: quote.fxRate,
        p_markup_percent: quote.markupPercent,
        p_charge_kobo: quote.chargeKobo,
      }
    );

    if (holdErr) {
      logServerError("verifications/hold", holdErr);
      return apiError(500, "Could not reserve wallet funds. Please try again.");
    }

    const holdResult = holdData as Record<string, unknown> | null;
    if (!holdResult || holdResult.ok !== true) {
      if (holdResult?.code === "insufficient_balance") {
        return apiError(402, "Insufficient wallet balance for this verification.", {
          code: "insufficient_balance",
          need_kobo: holdResult.need_kobo,
          balance_kobo: holdResult.balance_kobo,
        });
      }
      return apiError(400, "Could not start verification request.");
    }

    const existingVerification = holdResult.verification as Record<string, unknown>;
    if (holdResult.created === false) {
      return NextResponse.json({
        verification: existingVerification,
        idempotent: true,
        mockMode,
      });
    }

    const verificationId = String(existingVerification.id);

    // 2. Request US number from TextVerified (or mock) with Idempotency-Key + maxPrice
    try {
      const created = await createVerification({
        serviceName: matchedService?.serviceName ?? serviceName,
        capability,
        maxPrice: maxProviderPriceUsd(quote.providerCostUsd),
        idempotencyKey,
      });

      const { data: actData, error: actErr } = await admin.rpc(
        "verification_activate",
        {
          p_verification_id: verificationId,
          p_provider_verification_id: created.id,
          p_phone_number: created.number,
          p_provider_state: created.state,
          p_expires_at: created.endsAt,
          p_actual_provider_cost_usd: created.totalCost || quote.providerCostUsd,
        }
      );

      if (actErr) {
        logServerError("verifications/activate", actErr);
        return apiError(500, "Number issued but could not save state.");
      }

      const actResult = actData as Record<string, unknown> | null;
      return NextResponse.json(
        {
          verification: actResult?.verification ?? existingVerification,
          balance_after_kobo: holdResult.balance_after_kobo,
          mockMode,
        },
        { status: 201 }
      );
    } catch (providerErr) {
      const message =
        providerErr instanceof TextVerifiedError
          ? providerErr.message
          : "Provider could not assign a US number right now.";
      const status =
        providerErr instanceof TextVerifiedError &&
        providerErr.status >= 400 &&
        providerErr.status < 500
          ? providerErr.status
          : 502;

      // Always release hold when provider failed before assigning a number
      const { error: relErr } = await admin.rpc("verification_release", {
        p_verification_id: verificationId,
        p_new_status: "failed",
        p_provider_state: "failed",
        p_provider_error: message.slice(0, 300),
      });
      if (relErr) {
        logServerError("verifications/release-on-fail", relErr);
      }

      return apiError(
        status,
        `${message} Your wallet hold has been released.`
      );
    }
  } catch (err) {
    if (err instanceof TextVerifiedError) {
      return apiError(err.status >= 400 && err.status < 500 ? err.status : 502, err.message);
    }
    logServerError("verifications/create", err);
    return apiError(500, "Could not create US verification.");
  }
}
