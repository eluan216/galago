import type { SupabaseClient } from "@supabase/supabase-js";
import { isOwletEnabled, owletBalance } from "@/lib/providers/owlet";
import { logServerError } from "@/lib/security/http";

export const DEFAULT_LOW_BALANCE_NGN = 5000;

export function lowBalanceThresholdNgn(
  env: Record<string, string | undefined> = process.env
): number {
  const raw = Number(env.GALAGO_PROVIDER_BALANCE_ALERT_NGN || DEFAULT_LOW_BALANCE_NGN);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_LOW_BALANCE_NGN;
}

export async function refreshProviderBalanceAlert(
  admin: SupabaseClient
): Promise<{
  checked: boolean;
  low: boolean;
  balance: number | null;
  currency: string | null;
}> {
  if (!isOwletEnabled()) {
    return { checked: false, low: false, balance: null, currency: null };
  }
  try {
    const remote = await owletBalance();
    const balance = Number(remote.balance);
    const currency = remote.currency || "NGN";
    const low =
      Number.isFinite(balance) && balance < lowBalanceThresholdNgn();
    await admin.from("provider_balance_alerts").upsert(
      {
        id: true,
        balance: Number.isFinite(balance) ? balance : null,
        currency,
        low,
        checked_at: new Date().toISOString(),
        note: low
          ? "Provider wallet is below the Galago alert threshold"
          : "Provider wallet is above the alert threshold",
      },
      { onConflict: "id" }
    );
    if (low) {
      console.warn(
        `[provider_balance] low balance ${balance} ${currency} (threshold ${lowBalanceThresholdNgn()})`
      );
    }
    return {
      checked: true,
      low,
      balance: Number.isFinite(balance) ? balance : null,
      currency,
    };
  } catch (error) {
    logServerError("provider_balance", error);
    return { checked: false, low: false, balance: null, currency: null };
  }
}
