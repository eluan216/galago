import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  extractOtpCode,
  verifyWebhookSignature,
  type SmsWebhookData,
  type TextVerifiedWebhookEnvelope,
} from "@/lib/textverified";
import { apiError, logServerError } from "@/lib/security/http";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("x-webhook-signature");

    if (!verifyWebhookSignature(rawBody, signature)) {
      return apiError(401, "Invalid webhook signature.");
    }

    let payload: TextVerifiedWebhookEnvelope<Record<string, unknown>>;
    try {
      payload = JSON.parse(rawBody) as TextVerifiedWebhookEnvelope<
        Record<string, unknown>
      >;
    } catch {
      return apiError(400, "Malformed JSON payload.");
    }

    const eventName = typeof payload.event === "string" ? payload.event : "";
    const data =
      payload.data && typeof payload.data === "object" ? payload.data : {};

    const admin = createAdminClient();

    if (eventName === "v2.sms.received" || eventName.endsWith("sms.received")) {
      const sms = data as unknown as SmsWebhookData;
      const reservationId =
        typeof sms.reservationId === "string" ? sms.reservationId.trim() : "";

      if (!reservationId) {
        return NextResponse.json({ received: true, ignored: "no_reservation_id" });
      }

      const { data: row } = await admin
        .from("number_verifications")
        .select("id")
        .eq("provider_verification_id", reservationId)
        .maybeSingle();

      if (!row?.id) {
        return NextResponse.json({ received: true, ignored: "unknown_reservation" });
      }

      const otpCode = extractOtpCode(sms.parsedCode, sms.smsContent);
      const { error: settleErr } = await admin.rpc("verification_settle", {
        p_verification_id: row.id,
        p_sms_code: otpCode,
        p_sms_content: sms.smsContent ?? null,
        p_sms_from: sms.from ?? null,
        p_sms_received_at: sms.createdAt ?? payload.occurredAt ?? new Date().toISOString(),
        p_provider_state: "verificationCompleted",
      });

      if (settleErr) {
        logServerError("webhooks/textverified/settle", settleErr);
        return apiError(500, "Failed to settle verification.");
      }

      return NextResponse.json({ received: true, settled: true });
    }

    // Handle reservation status / cancellation / timeout updates idempotently
    if (
      eventName.includes("verification") ||
      eventName.includes("reservation")
    ) {
      const reservationId =
        (typeof data.reservationId === "string" && data.reservationId.trim()) ||
        (typeof data.id === "string" && data.id.trim()) ||
        "";

      if (reservationId) {
        const { data: row } = await admin
          .from("number_verifications")
          .select("id, status")
          .eq("provider_verification_id", reservationId)
          .maybeSingle();

        if (row?.id && row.status === "active") {
          const lower = eventName.toLowerCase();
          if (lower.includes("cancel")) {
            await admin.rpc("verification_release", {
              p_verification_id: row.id,
              p_new_status: "cancelled",
              p_provider_state: "verificationCanceled",
              p_provider_error: null,
            });
          } else if (lower.includes("timeout") || lower.includes("expire")) {
            await admin.rpc("verification_release", {
              p_verification_id: row.id,
              p_new_status: "expired",
              p_provider_state: "verificationTimedOut",
              p_provider_error: null,
            });
          } else if (lower.includes("report")) {
            await admin.rpc("verification_release", {
              p_verification_id: row.id,
              p_new_status: "reported",
              p_provider_state: "verificationReported",
              p_provider_error: null,
            });
          }
        }
      }
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    logServerError("webhooks/textverified", err);
    return apiError(500, "Webhook processing failed.");
  }
}
