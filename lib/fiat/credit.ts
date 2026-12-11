/** Shared Paystack → wallet credit (idempotent via fiat_deposits.reference). */

import type { SupabaseClient } from "@supabase/supabase-js";

type FiatDepositRow = {
  id: string;
  status: string;
  user_id: string;
  amount_kobo: number;
};

export function matchesFiatDeposit(
  deposit: Pick<FiatDepositRow, "user_id" | "amount_kobo"> | null,
  userId: string,
  amountKobo: number
): boolean {
  return Boolean(
    deposit &&
      deposit.user_id === userId &&
      Number(deposit.amount_kobo) === amountKobo
  );
}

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

  if (
    !reference ||
    !userId ||
    !Number.isSafeInteger(amountKobo) ||
    amountKobo <= 0
  ) {
    return { ok: false, error: "invalid_deposit" };
  }

  const { data: existing, error: lookupError } = await admin
    .from("fiat_deposits")
    .select("id, status, user_id, amount_kobo")
    .eq("provider", "paystack")
    .eq("reference", reference)
    .maybeSingle();

  if (lookupError) return { ok: false, error: lookupError.message };

  if (existing && !matchesFiatDeposit(existing, userId, amountKobo)) {
    return { ok: false, error: "deposit_mismatch" };
  }

  if (existing?.status === "confirmed") {
    return { ok: true, already: true };
  }

  let depositId = existing?.id;

  if (!existing) {
    const { data: inserted, error: insertError } = await admin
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

    if (insertError || !inserted) {
      // A concurrent callback/webhook may have won the unique
      // (provider, reference) insert. Re-read and verify ownership and amount
      // before using its deposit ID; never trust a conflicting reference.
      const { data: raced, error: rereadError } = await admin
        .from("fiat_deposits")
        .select("id, status, user_id, amount_kobo")
        .eq("provider", "paystack")
        .eq("reference", reference)
        .maybeSingle();

      if (rereadError) return { ok: false, error: rereadError.message };
      if (!raced) {
        return {
          ok: false,
          error: insertError?.message || "deposit_insert_failed",
        };
      }
      if (!matchesFiatDeposit(raced, userId, amountKobo)) {
        return { ok: false, error: "deposit_mismatch" };
      }
      if (raced.status === "confirmed") return { ok: true, already: true };
      depositId = raced.id;
    } else {
      depositId = inserted.id;
    }
  }

  if (!depositId) return { ok: false, error: "deposit_id_missing" };

  const { data: result, error: creditError } = await admin.rpc("credit_wallet", {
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

  if (creditError) return { ok: false, error: creditError.message };

  if (
    !result ||
    typeof result !== "object" ||
    (result as Record<string, unknown>).ok !== true
  ) {
    const code =
      result && typeof result === "object"
        ? String((result as Record<string, unknown>).code || "credit_failed")
        : "credit_failed";
    return { ok: false, error: code };
  }

  // If this write fails after the wallet credit, return a retryable failure.
  // The next delivery is safe: credit_wallet is idempotent and will only
  // complete the deposit status transition.
  const { error: updateError } = await admin
    .from("fiat_deposits")
    .update({
      status: "confirmed",
      confirmed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      metadata: { paid_at: paidAt, channel },
    })
    .eq("id", depositId)
    .eq("status", "pending");

  if (updateError) return { ok: false, error: updateError.message };

  return {
    ok: true,
    already: (result as Record<string, unknown>).already_processed === true,
  };
}
