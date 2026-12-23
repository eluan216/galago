import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  extractOtpCode,
  getVerification,
  isTextVerifiedMockMode,
  listSms,
} from "@/lib/textverified";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!UUID_PATTERN.test(id)) {
      return apiError(400, "Invalid verification ID.");
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return apiError(401, "Unauthorized");
    }

    const rl = rateLimit(
      `verifications_poll:${clientKey(request, user.id)}`,
      60,
      60_000
    );
    if (!rl.ok) {
      return apiError(429, "Too many requests");
    }

    const { data: row, error } = await supabase
      .from("number_verifications")
      .select(
        "id, user_id, provider_verification_id, is_mock, service_name, service_label, capability, phone_number, never_refundable, customer_usd, charge_kobo, held_kobo, status, provider_state, sms_code, sms_content, sms_from, sms_received_at, provider_error, expires_at, created_at"
      )
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (error || !row) {
      return apiError(404, "Verification not found.");
    }

    // Only poll TextVerified while the verification is still active
    if (row.status === "active" && row.provider_verification_id) {
      const admin = createAdminClient();
      try {
        const [remote, smsList] = await Promise.all([
          getVerification(row.provider_verification_id),
          listSms({
            reservationId: row.provider_verification_id,
            reservationType: "verification",
          }),
        ]);

        const latestSms = smsList[0] ?? null;
        const otpCode = extractOtpCode(
          latestSms?.parsedCode,
          latestSms?.smsContent
        );

        if (latestSms || remote.state === "verificationCompleted") {
          const { data: settleData, error: settleErr } = await admin.rpc(
            "verification_settle",
            {
              p_verification_id: row.id,
              p_sms_code: otpCode,
              p_sms_content: latestSms?.smsContent ?? null,
              p_sms_from: latestSms?.from ?? null,
              p_sms_received_at:
                latestSms?.createdAt ?? new Date().toISOString(),
              p_provider_state: remote.state,
            }
          );
          if (settleErr) {
            logServerError("verifications/poll-settle", settleErr);
          } else {
            const resObj = settleData as Record<string, unknown> | null;
            if (resObj?.verification) {
              return NextResponse.json({
                verification: resObj.verification,
                mockMode: isTextVerifiedMockMode(),
              });
            }
          }
        } else if (
          remote.state === "verificationTimedOut" ||
          remote.state === "verificationCanceled" ||
          remote.state === "verificationRefunded" ||
          remote.state === "verificationReported" ||
          (row.expires_at && Date.now() >= Date.parse(row.expires_at))
        ) {
          const newStatus =
            remote.state === "verificationCanceled"
              ? "cancelled"
              : remote.state === "verificationReported"
              ? "reported"
              : "expired";

          const { data: relData, error: relErr } = await admin.rpc(
            "verification_release",
            {
              p_verification_id: row.id,
              p_new_status: newStatus,
              p_provider_state: remote.state,
              p_provider_error: null,
            }
          );
          if (relErr) {
            logServerError("verifications/poll-release", relErr);
          } else {
            const resObj = relData as Record<string, unknown> | null;
            if (resObj?.verification) {
              return NextResponse.json({
                verification: resObj.verification,
                refunded: Boolean(resObj.refunded),
                mockMode: isTextVerifiedMockMode(),
              });
            }
          }
        }
      } catch (pollErr) {
        logServerError("verifications/poll", pollErr);
        // Return last known DB state rather than breaking the polling loop
      }
    }

    return NextResponse.json({
      verification: row,
      mockMode: isTextVerifiedMockMode(),
    });
  } catch (err) {
    logServerError("verifications/get", err);
    return apiError(500, "Could not fetch verification.");
  }
}
