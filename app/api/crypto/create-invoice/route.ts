/**
 * POST /api/crypto/create-invoice
 * Body: { amount_usd: number, pay_currency: string }
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createNowPaymentsInvoice } from "@/lib/crypto/nowpayments";
import { findPayOption, MIN_USD_DEPOSIT } from "@/lib/crypto/currencies";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimit } from "@/lib/security/rate-limit";
import { isNowPaymentsConfigured } from "@/lib/ops/vendor-status";

function ngnRate(): number {
  const r = Number(
    process.env.USDT_NGN_RATE || process.env.USD_NGN_RATE || "1600"
  );
  return r > 0 ? r : 1600;
}

export async function POST(req: NextRequest) {
  try {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return apiError(503, "Wallet funding is temporarily unavailable.");
    }
    if (!isNowPaymentsConfigured()) {
      return apiError(
        503,
        "Crypto deposits are unavailable until NOWPayments is configured. No invoice was created."
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return apiError(401, "Unauthorized");

    const rl = rateLimit(`crypto_inv:${clientKey(req, user.id)}`, 10, 60_000);
    if (!rl.ok) {
      return apiError(429, "Too many requests", {
        retry_after: rl.retryAfterSec,
      });
    }

    const body = await req.json();

    let amountUsd = Number(body.amount_usd);
    if (!amountUsd && body.amount_usdt) amountUsd = Number(body.amount_usdt);
    if (!amountUsd && body.amount_ngn) {
      amountUsd = Number(body.amount_ngn) / ngnRate();
    }

    if (!Number.isFinite(amountUsd) || amountUsd < MIN_USD_DEPOSIT) {
      return apiError(
        400,
        `Minimum deposit is $${MIN_USD_DEPOSIT} USD equivalent`
      );
    }
    if (amountUsd > 50_000) {
      return apiError(400, "Amount exceeds maximum");
    }

    amountUsd = Math.round(amountUsd * 100) / 100;

    let payId = String(body.pay_currency || "").toLowerCase().trim();
    if (!payId && body.network) {
      payId = body.network === "ERC20" ? "usdterc20" : "usdttrc20";
    }
    if (!payId) payId = "usdttrc20";

    const option = findPayOption(payId);
    if (!option) return apiError(400, "Unsupported pay currency");

    const rate = ngnRate();
    const amountNgnKobo = Math.round(amountUsd * rate * 100);

    const admin = createAdminClient();
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://galagong.com";

    const { data: deposit, error: insertError } = await admin
      .from("crypto_deposits")
      .insert({
        user_id: user.id,
        provider: "nowpayments",
        network: option.network,
        currency: option.ticker,
        amount_ngn_kobo: amountNgnKobo,
        amount_crypto: amountUsd,
        status: "pending",
        metadata: {
          amount_usd: amountUsd,
          rate_ngn: rate,
          pay_currency: option.id,
          ticker: option.ticker,
        },
      })
      .select("id")
      .single();

    if (insertError || !deposit) {
      logServerError("crypto_deposit_insert", insertError);
      return apiError(500, "Failed to create deposit record");
    }

    try {
      const invoice = await createNowPaymentsInvoice({
        price_amount: amountUsd,
        price_currency: "usd",
        pay_currency: option.id,
        order_id: deposit.id,
        order_description: `Galago wallet top-up $${amountUsd} via ${option.label}`,
        ipn_callback_url: `${appUrl}/api/crypto/webhook`,
        success_url: `${appUrl}/dashboard/wallet?deposit=success`,
        cancel_url: `${appUrl}/dashboard/wallet?deposit=cancelled`,
      });

      await admin
        .from("crypto_deposits")
        .update({
          external_id: String(invoice.id),
          pay_url: invoice.invoice_url,
          metadata: {
            amount_usd: amountUsd,
            rate_ngn: rate,
            pay_currency: option.id,
            ticker: option.ticker,
            invoice_id: invoice.id,
          },
        })
        .eq("id", deposit.id);

      return NextResponse.json({
        deposit_id: deposit.id,
        pay_url: invoice.invoice_url,
        amount_usd: amountUsd,
        amount_ngn_kobo: amountNgnKobo,
        pay_currency: option.id,
        ticker: option.ticker,
        network: option.network,
      });
    } catch (invoiceErr) {
      logServerError("nowpayments_invoice", invoiceErr);
      await admin
        .from("crypto_deposits")
        .update({ status: "failed" })
        .eq("id", deposit.id);
      return apiError(502, "Failed to create invoice");
    }
  } catch (err) {
    logServerError("crypto_create_invoice", err);
    return apiError(500, "Internal server error");
  }
}
