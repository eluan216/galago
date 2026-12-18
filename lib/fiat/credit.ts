/** Shared Paystack → wallet credit (idempotent via fiat_deposits.reference). */

import type { SupabaseClient } from "@supabase/supabase-js";

export async function creditFiatDeposit(
  admin: SupabaseClient,
  opts: {
    reference: string;
    userId: string;
    amountKobo: number;
    paidAt?: string | null;
    channel?: string;
  }
): Promise<{ ok: true; already?: boolean } | { ok: false; error: string }> {
  const { reference, userId, amountKobo, paidAt, channel } = opts;

  if (!Number.isInteger(amountKobo) || amountKobo <= 0) {
    return { ok: false, error: "invalid_amount" };
  }

  const { data: existing } = await admin
    .from("fiat_deposits")
    .select("id, status, user_id, amount_kobo")
    .eq("provider", "paystack")
    .eq("reference", reference)
    .maybeSingle();

  if (!existing) {
    return { ok: false, error: "deposit_not_found" };
  }
  if (existing.status === "confirmed") {
    return { ok: true, already: true };
  }
  if (existing.user_id !== userId || existing.amount_kobo !== amountKobo) {
    return { ok: false, error: "deposit_mismatch" };
  }

  const { data: result, error } = await admin.rpc("credit_wallet", {
    p_user_id: existing.user_id,
    p_amount_kobo: existing.amount_kobo,
    p_type: "fund_fiat",
    p_reference_type: "fiat_deposit",
    p_reference_id: existing.id,
    p_description: `Paystack ${reference}`,
    p_metadata: {
      provider: "paystack",
      reference,
      paid_at: paidAt,
      channel,
    },
  });

  if (error) return { ok: false, error: error.message };
  const credited = result as Record<string, unknown>;
  if (!credited.ok) {
    return { ok: false, error: "credit_failed" };
  }

  await admin
    .from("fiat_deposits")
    .update({
      status: "confirmed",
      confirmed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      metadata: { paid_at: paidAt, channel },
    })
    .eq("id", existing.id)
    .eq("status", "pending");

  return { ok: true, already: credited.already_processed === true };
}
