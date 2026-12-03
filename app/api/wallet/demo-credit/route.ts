/**
 * POST /api/wallet/demo-credit
 * Test-only ₦5,000 credit. Hard-blocked in production.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimit } from "@/lib/security/rate-limit";

const DEMO_KOBO = 500_000;

function isProduction() {
  return (
    process.env.VERCEL_ENV === "production" ||
    process.env.NODE_ENV === "production"
  );
}

export async function POST(req: NextRequest) {
  try {
    if (isProduction() || process.env.DEMO_CREDIT_ENABLED !== "true") {
      return apiError(403, "Demo credit is disabled");
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return apiError(401, "Unauthorized");

    const rl = rateLimit(`demo:${clientKey(req, user.id)}`, 3, 60 * 60_000);
    if (!rl.ok) {
      return apiError(429, "Too many requests", {
        retry_after: rl.retryAfterSec,
      });
    }

    const admin = createAdminClient();
    const { data: result, error } = await admin.rpc("credit_wallet", {
      p_user_id: user.id,
      p_amount_kobo: DEMO_KOBO,
      p_type: "fund_fiat",
      p_reference_type: "demo_credit",
      p_reference_id: null,
      p_description: "Demo credit for testing hold → settle loop",
      p_metadata: { one_time: true },
    });
    if (error) {
      logServerError("demo_credit", error);
      return apiError(500, "Demo credit failed");
    }
    const value = result as Record<string, unknown>;
    if (value.already_processed) {
      return apiError(409, "Demo credit has already been claimed for this account");
    }
    if (!value.ok) return apiError(500, "Demo credit failed");
    return NextResponse.json(value);
  } catch (err) {
    logServerError("demo_credit", err);
    return apiError(500, "Demo credit failed");
  }
}
