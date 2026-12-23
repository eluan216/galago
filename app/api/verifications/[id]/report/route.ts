import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { reportVerification, TextVerifiedError } from "@/lib/textverified";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(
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
      `verifications_report:${clientKey(request, user.id)}`,
      12,
      60_000
    );
    if (!rl.ok) {
      return apiError(429, "Too many requests");
    }

    const { data: row, error } = await supabase
      .from("number_verifications")
      .select("id, user_id, provider_verification_id, status, never_refundable")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (error || !row) {
      return apiError(404, "Verification not found.");
    }

    if (row.status !== "active") {
      return apiError(
        409,
        `Verification is already ${row.status} and cannot be reported.`
      );
    }

    if (row.provider_verification_id) {
      await reportVerification(row.provider_verification_id);
    }

    const admin = createAdminClient();
    const { data: relData, error: relErr } = await admin.rpc(
      "verification_release",
      {
        p_verification_id: row.id,
        p_new_status: "reported",
        p_provider_state: "verificationReported",
        p_provider_error: "Reported bad number by user",
      }
    );

    if (relErr) {
      logServerError("verifications/report-release", relErr);
      return apiError(500, "Reported to provider, but failed to update wallet.");
    }

    const result = relData as Record<string, unknown> | null;
    return NextResponse.json({
      verification: result?.verification ?? null,
      refunded: Boolean(result?.refunded),
      refund_kobo: result?.refund_kobo ?? 0,
      balance_after_kobo: result?.balance_after_kobo ?? null,
    });
  } catch (err) {
    if (err instanceof TextVerifiedError) {
      return apiError(
        err.status >= 400 && err.status < 500 ? err.status : 502,
        err.message
      );
    }
    logServerError("verifications/report", err);
    return apiError(500, "Could not report verification.");
  }
}
