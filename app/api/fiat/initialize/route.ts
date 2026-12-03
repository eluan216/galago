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

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return apiError(401, "Unauthorized");

    const rl = rateLimit(`fiat_init:${clientKey(req, user.id)}`, 10, 60_000);
    if (!rl.ok) {
      return apiError(429, "Too many requests", {
        retry_after: rl.retryAfterSec,
      });
    }

    const body = await req.json();
    const amount_ngn = Number(body.amount_ngn);

    if (!amount_ngn || amount_ngn < 100) {
      return apiError(400, "Minimum deposit is ₦100");
    }
    if (amount_ngn > 5_000_000) {
      return apiError(400, "Amount exceeds maximum");
    }

    const amountKobo = Math.round(amount_ngn * 100);
    const reference = `galago_${user.id.slice(0, 8)}_${randomUUID().slice(0, 12)}`;

    const admin = createAdminClient();
    const { error: depErr } = await admin.from("fiat_deposits").insert({
      user_id: user.id,
      provider: "paystack",
      reference,
      amount_kobo: amountKobo,
      status: "pending",
      metadata: { amount_ngn },
    });
    if (depErr) {
      logServerError("fiat_initialize_insert", depErr);
      return apiError(500, "Failed to initialize payment");
    }

    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL || "https://galago-swart.vercel.app";

    const init = await initializePaystackTransaction({
      email: user.email!,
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
  } catch (err) {
    logServerError("fiat_initialize", err);
    return apiError(500, "Failed to initialize payment");
  }
}
