/**
 * GET /api/fiat/callback — Paystack browser redirect after payment.
 * Verifies transaction and credits once via fiat_deposits.
 */

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyPaystackTransaction } from "@/lib/paystack";
import { creditFiatDeposit } from "@/lib/fiat/credit";
import { logServerError } from "@/lib/security/http";

export async function GET(req: NextRequest) {
  const reference =
    req.nextUrl.searchParams.get("reference") ||
    req.nextUrl.searchParams.get("trxref");

  if (!reference) {
    return NextResponse.redirect(
      new URL("/dashboard/wallet?error=missing_ref", req.url)
    );
  }

  try {
    const tx = await verifyPaystackTransaction(reference);

    if (tx.status !== "success") {
      return NextResponse.redirect(
        new URL("/dashboard/wallet?error=payment_failed", req.url)
      );
    }

    const admin = createAdminClient();
    const { data: deposit } = await admin
      .from("fiat_deposits")
      .select("user_id, amount_kobo")
      .eq("provider", "paystack")
      .eq("reference", reference)
      .maybeSingle();
    if (!deposit) {
      return NextResponse.redirect(
        new URL("/dashboard/wallet?error=invalid_meta", req.url)
      );
    }
    if (
      !Number.isInteger(deposit.amount_kobo) ||
      deposit.amount_kobo <= 0 ||
      tx.amount !== deposit.amount_kobo
    ) {
      return NextResponse.redirect(
        new URL("/dashboard/wallet?error=amount_mismatch", req.url)
      );
    }

    const credited = await creditFiatDeposit(admin, {
      reference,
      userId: deposit.user_id,
      amountKobo: deposit.amount_kobo,
      paidAt: tx.paid_at,
    });

    if (!credited.ok) {
      logServerError("fiat_callback_credit", credited.error);
      return NextResponse.redirect(
        new URL("/dashboard/wallet?error=credit_failed", req.url)
      );
    }

    return NextResponse.redirect(
      new URL("/dashboard/wallet?deposit=success", req.url)
    );
  } catch (err) {
    logServerError("fiat_callback", err);
    return NextResponse.redirect(
      new URL("/dashboard/wallet?error=verify_failed", req.url)
    );
  }
}
