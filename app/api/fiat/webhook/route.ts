/**
 * POST /api/fiat/webhook — Paystack webhook (charge.success).
 * Primary credit path; callback redirect is UX-only backup.
 * Verify signature: HMAC SHA512 of raw body with PAYSTACK_SECRET_KEY.
 */

import { createHmac, timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { creditFiatDeposit } from "@/lib/fiat/credit";
import { apiError, logServerError } from "@/lib/security/http";

function verifyPaystackSignature(rawBody: string, signature: string | null) {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret || !signature) return false;
  const hash = createHmac("sha512", secret).update(rawBody).digest("hex");
  const a = Buffer.from(hash);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-paystack-signature");
    if (!verifyPaystackSignature(rawBody, signature)) {
      return apiError(401, "Invalid signature");
    }

    let event: {
      event?: string;
      data?: {
        reference?: string;
        status?: string;
        amount?: number;
        paid_at?: string;
        channel?: string;
        metadata?: { user_id?: string; amount_kobo?: number };
      };
    };
    try {
      event = JSON.parse(rawBody);
    } catch {
      return apiError(400, "Invalid JSON");
    }

    if (event.event !== "charge.success") {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const data = event.data;
    const reference = data?.reference;
    if (!reference || data?.status !== "success") {
      return NextResponse.json({ ok: true });
    }

    const admin = createAdminClient();
    const { data: deposit } = await admin
      .from("fiat_deposits")
      .select("user_id, amount_kobo, status")
      .eq("provider", "paystack")
      .eq("reference", reference)
      .maybeSingle();
    if (!deposit) {
      logServerError("fiat_webhook", "unknown reference");
      return apiError(400, "Unknown payment reference");
    }
    if (data.amount !== deposit.amount_kobo) {
      logServerError("fiat_webhook", "amount mismatch");
      return apiError(400, "Amount mismatch");
    }

    const credited = await creditFiatDeposit(admin, {
      reference,
      userId: deposit.user_id,
      amountKobo: deposit.amount_kobo,
      paidAt: data.paid_at,
      channel: data.channel,
    });

    if (!credited.ok) {
      logServerError("fiat_webhook_credit", credited.error);
      return apiError(500, "Credit failed");
    }

    return NextResponse.json({ ok: true, already: credited.already === true });
  } catch (err) {
    logServerError("fiat_webhook", err);
    return apiError(500, "Webhook failed");
  }
}
