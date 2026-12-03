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

  const { data: existing } = await admin
    .from("fiat_deposits")
    .select("id, status, user_id, amount_kobo")
    .eq("provider", "paystack")
    .eq("reference", reference)
    .maybeSingle();

  if (existing?.status === "confirmed") {
    return { ok: true, already: true };
  }

  let depositId = existing?.id as string | undefined;

  if (!existing) {
    const { data: inserted, error: insErr } = await admin
      .from("fiat_deposits")
      .insert({
        user_id: userId,
        provider: "paystack",
        reference,
        amount_kobo: amountKobo,
        status: "pending",
        metadata: { paid_at: paidAt, channel },
      })
      .select("id")
      .single();
    if (insErr || !inserted) {
      // Race: another worker inserted
      const { data: again } = await admin
        .from("fiat_deposits")
        .select("id, status")
        .eq("provider", "paystack")
        .eq("reference", reference)
        .maybeSingle();
      if (again?.status === "confirmed") return { ok: true, already: true };
      if (!again) return { ok: false, error: insErr?.message || "insert_failed" };
      depositId = again.id;
    } else {
      depositId = inserted.id;
    }
  } else {
    if (existing.user_id !== userId || existing.amount_kobo !== amountKobo) {
      return { ok: false, error: "deposit_mismatch" };
    }
  }

  const { data: result, error } = await admin.rpc("credit_wallet", {
    p_user_id: userId,
    p_amount_kobo: amountKobo,
    p_type: "fund_fiat",
    p_reference_type: "fiat_deposit",
    p_reference_id: depositId,
    p_description: `Paystack ${reference}`,
    p_metadata: {
      provider: "paystack",
      reference,
      paid_at: paidAt,
      channel,
    },
  });

  if (error) return { ok: false, error: error.message };
  if (!(result as Record<string, unknown>).ok) {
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
    .eq("id", depositId!)
    .eq("status", "pending");

  return { ok: true };
}
