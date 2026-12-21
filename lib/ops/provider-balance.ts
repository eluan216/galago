import type { SupabaseClient } from "@supabase/supabase-js";
import {
  activeProviderId,
  isOwletEnabled,
  owletBalance,
} from "@/lib/providers/owlet";
import { fixedUsdNgnRate, getUsdNgnRate } from "@/lib/marketplace/fx";
import { logServerError } from "@/lib/security/http";

export const DEFAULT_LOW_BALANCE_NGN = 5000;

type Env = Record<string, string | undefined>;

export function lowBalanceThresholdNgn(env: Env = process.env): number {
  const raw = Number(env.GALAGO_PROVIDER_BALANCE_ALERT_NGN || DEFAULT_LOW_BALANCE_NGN);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_LOW_BALANCE_NGN;
}

/** Optional USD threshold; when set it wins for USD provider balances. */
export function lowBalanceThresholdUsd(env: Env = process.env): number | null {
  const raw = env.GALAGO_PROVIDER_BALANCE_ALERT_USD;
  if (raw == null || raw.trim() === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export type ProviderBalanceCheck = {
  balance: number;
  currency: string;
  balanceUsd: number | null;
  balanceNgn: number | null;
  fxRate: number | null;
  low: boolean;
  threshold: string;
};

/**
 * Normalise a provider balance. smm24h.com reports USD; legacy panels report
 * NGN. USD balances are converted with the active USD→NGN rate.
 */
export function evaluateProviderBalance(input: {
  balance: number;
  currency: string | null | undefined;
  fxRate: number;
  thresholdNgn?: number;
  thresholdUsd?: number | null;
  assumeUsd?: boolean;
}): ProviderBalanceCheck {
  const currency = (
    input.currency || (input.assumeUsd ? "USD" : "NGN")
  ).toUpperCase();
  const thresholdNgn = input.thresholdNgn ?? lowBalanceThresholdNgn();
  const thresholdUsd = input.thresholdUsd ?? null;
  const balance = input.balance;
  if (currency === "USD") {
    const balanceNgn = round2(balance * input.fxRate);
    const low =
      thresholdUsd != null ? balance < thresholdUsd : balanceNgn < thresholdNgn;
    return {
      balance,
      currency,
      balanceUsd: balance,
      balanceNgn,
      fxRate: input.fxRate,
      low,
      threshold:
        thresholdUsd != null
          ? "${thresholdUsd} USD"
          : "${thresholdNgn} NGN (${round2(thresholdNgn / input.fxRate)} USD)",
    };
  }
  return {
    balance,
    currency,
    balanceUsd: input.fxRate > 0 ? round2(balance / input.fxRate) : null,
    balanceNgn: balance,
    fxRate: currency === "NGN" ? input.fxRate : null,
    low: balance < thresholdNgn,
    threshold: "${thresholdNgn} NGN",
  };
}

export async function refreshProviderBalanceAlert(
  admin: SupabaseClient
): Promise<{
  checked: boolean;
  low: boolean;
  balance: number | null;
  currency: string | null;
  balance_usd?: number | null;
  balance_ngn?: number | null;
}> {
  if (!isOwletEnabled()) {
    return { checked: false, low: false, balance: null, currency: null };
  }
  try {
    const remote = await owletBalance();
    const balance = Number(remote.balance);
    const provider = activeProviderId();
    const fx = await getUsdNgnRate().catch(() => ({ rate: fixedUsdNgnRate() }));
    const check = evaluateProviderBalance({
      balance: Number.isFinite(balance) ? balance : 0,
      currency: remote.currency,
      fxRate: fx.rate,
      thresholdNgn: lowBalanceThresholdNgn(),
      thresholdUsd: lowBalanceThresholdUsd(),
      assumeUsd: provider === "smm24h",
    });
    const low = Number.isFinite(balance) && check.low;
    const dual =
      check.balanceUsd != null && check.balanceNgn != null
        ? `${check.balanceUsd} USD ≈ ₦${check.balanceNgn.toLocaleString("en-NG")}`
        : `${balance} ${check.currency}`;
    await admin.from("provider_balance_alerts").upsert(
      {
        id: true,
        balance: Number.isFinite(balance) ? balance : null,
        currency: check.currency,
        low,
        checked_at: new Date().toISOString(),
        note: low
          ? "Provider wallet ${dual} is below the Galago alert threshold (${check.threshold})"
          : "Provider wallet ${dual} is above the alert threshold (${check.threshold})",
      },
      { onConflict: "id" }
    );
    if (low) {
      console.warn(
        `[provider_balance] low balance ${dual} (threshold ${check.threshold})`
      );
    }
    return {
      checked: true,
      low,
      balance: Number.isFinite(balance) ? balance : null,
      currency: check.currency,
      balance_usd: check.balanceUsd,
      balance_ngn: check.balanceNgn,
    };
  } catch (error) {
    logServerError("provider_balance", error);
    return { checked: false, low: false, balance: null, currency: null };
  }
}
