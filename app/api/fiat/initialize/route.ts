/**
 * POST /api/fiat/initialize
 * Creates fiat_deposits row + Paystack authorization URL.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { initializePaystackTransaction } from "@/lib/paystack";
import { randomUUID } from "crypto";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimit } from "@/lib/security/rate-limit";
import { isPaystackConfigured } from "@/lib/ops/vendor-status";
import {
  FIAT_RECORD_FAILED,
  FIAT_SETUP_INCOMPLETE,
  FIAT_START_FAILED,
  FIAT_UNAVAILABLE,
  isMissingServiceRoleError,
} from "@/lib/funding/errors";

function parseDepositNgn(value: unknown): number | null {
  const amount =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : NaN;
  if (!Number.isInteger(amount) || amount < 100 || amount > 5_000_000) {
    return null;
  }
  return amount;
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return apiError(401, "Sign in to fund your wallet.");

    const rl = rateLimit(`fiat_init:${clientKey(req, user.id)}`, 10, 60_000);
    if (!rl.ok) {
      return apiError(429, "Too many requests", {
        retry_after: rl.retryAfterSec,
      });
    }

    if (!isPaystackConfigured()) {
      return apiError(503, FIAT_UNAVAILABLE);
    }
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return apiError(503, FIAT_SETUP_INCOMPLETE);
    }
    if (!user.email) {
      return apiError(400, "Add an email address to your account before funding.");
    }

    let body: { amount_ngn?: unknown };
    try {
      body = (await req.json()) as typeof body;
    } catch {
      return apiError(400, "Enter a whole naira amount between ₦100 and ₦5,000,000");
    }
    const amountNgn = parseDepositNgn(body.amount_ngn);
    if (amountNgn == null) {
      return apiError(400, "Enter a whole naira amount between ₦100 and ₦5,000,000");
    }

    const amountKobo = amountNgn * 100;
    const reference = `galago_${user.id.slice(0, 8)}_${randomUUID().slice(0, 12)}`;

    const admin = createAdminClient();
    const { data: deposit, error: depErr } = await admin
      .from("fiat_deposits")
      .insert({
        user_id: user.id,
        provider: "paystack",
        reference,
        amount_kobo: amountKobo,
        status: "pending",
        metadata: { amount_ngn: amountNgn },
      })
      .select("id")
      .single();
    if (depErr || !deposit) {
      logServerError("fiat_initialize_insert", depErr);
      return apiError(503, FIAT_RECORD_FAILED);
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://galagong.com";

    try {
      const init = await initializePaystackTransaction({
        email: user.email,
        amount_kobo: amountKobo,
        reference,
        callback_url: `${appUrl}/api/fiat/callback`,
        metadata: {
          user_id: user.id,
          amount_kobo: amountKobo,
          type: "wallet_fund",
        },
      });

      return NextResponse.json({
        authorization_url: init.authorization_url,
        reference: init.reference,
      });
    } catch (initErr) {
      logServerError("fiat_initialize_paystack", initErr);
      await admin
        .from("fiat_deposits")
        .update({
          status: "failed",
          updated_at: new Date().toISOString(),
        })
        .eq("id", deposit.id)
        .eq("status", "pending");
      return apiError(502, FIAT_START_FAILED);
    }
  } catch (err) {
    logServerError("fiat_initialize", err);
    if (isMissingServiceRoleError(err)) {
      return apiError(503, FIAT_SETUP_INCOMPLETE);
    }
    return apiError(500, FIAT_START_FAILED);
  }
}
