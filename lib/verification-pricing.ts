import { getUsdNgnRate, type FxQuote } from "@/lib/marketplace/fx";

/**
 * USD-canonical pricing for TextVerified US number verifications.
 *
 * Customer USD = ceil_cents(providerCostUsd + max(providerCostUsd * markupPercent / 100, minProfitUsd))
 * Customer NGN kobo = ceil(customerUsd * usdNgnRate * 100)
 */

export const DEFAULT_VERIFICATION_MARKUP_PERCENT = 25;
export const DEFAULT_VERIFICATION_MIN_PROFIT_USD = 0.25;

type Env = Record<string, string | undefined>;

export interface VerificationPriceQuote {
  providerCostUsd: number;
  profitUsd: number;
  customerUsd: number;
  markupPercent: number;
  minProfitUsd: number;
  fxRate: number;
  fxSource: "live" | "fixed";
  chargeKobo: number;
  chargeNgn: number;
}

function envNumber(env: Env, name: string): number | null {
  const raw = env[name];
  if (raw == null || raw.trim() === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export function verificationMarkupPercent(env: Env = process.env): number {
  const value = envNumber(env, "VERIFICATION_MARKUP_PERCENT");
  if (value == null || value < 0 || value > 200) {
    return DEFAULT_VERIFICATION_MARKUP_PERCENT;
  }
  return value;
}

export function verificationMinProfitUsd(env: Env = process.env): number {
  const value = envNumber(env, "VERIFICATION_MIN_PROFIT_USD");
  if (value == null || value < 0 || value > 50) {
    return DEFAULT_VERIFICATION_MIN_PROFIT_USD;
  }
  return value;
}

function ceilUsdCents(amount: number): number {
  return Math.ceil(amount * 100 - 1e-9) / 100;
}

/**
 * Pure USD -> NGN pricing calculation given an FX quote.
 */
export function priceVerificationUsd(
  providerCostUsd: number,
  fxQuote: FxQuote,
  env: Env = process.env
): VerificationPriceQuote | null {
  if (
    !Number.isFinite(providerCostUsd) ||
    providerCostUsd <= 0 ||
    !Number.isFinite(fxQuote.rate) ||
    fxQuote.rate <= 0
  ) {
    return null;
  }

  const markupPercent = verificationMarkupPercent(env);
  const minProfitUsd = verificationMinProfitUsd(env);

  const rawProfit = Math.max(
    providerCostUsd * (markupPercent / 100),
    minProfitUsd
  );
  const customerUsd = ceilUsdCents(providerCostUsd + rawProfit);
  const profitUsd = Math.round((customerUsd - providerCostUsd) * 10_000) / 10_000;
  const chargeKobo = Math.ceil(customerUsd * fxQuote.rate * 100 - 1e-9);

  if (!Number.isSafeInteger(chargeKobo) || chargeKobo <= 0) {
    return null;
  }

  return {
    providerCostUsd: Math.round(providerCostUsd * 10_000) / 10_000,
    profitUsd,
    customerUsd,
    markupPercent,
    minProfitUsd,
    fxRate: fxQuote.rate,
    fxSource: fxQuote.source,
    chargeKobo,
    chargeNgn: chargeKobo / 100,
  };
}

/**
 * Fetches the current USD->NGN rate via Galago's FX helper and prices a verification.
 */
export async function quoteVerificationPrice(
  providerCostUsd: number,
  options: { env?: Env; fetchImpl?: typeof fetch; now?: number } = {}
): Promise<VerificationPriceQuote | null> {
  const fxQuote = await getUsdNgnRate({
    env: options.env,
    fetchImpl: options.fetchImpl,
    now: options.now,
  });
  return priceVerificationUsd(providerCostUsd, fxQuote, options.env);
}

/**
 * Max upstream price sent to TextVerified's maxPrice parameter so an upstream
 * price spike cannot exceed what Galago quoted the customer.
 */
export function maxProviderPriceUsd(providerCostUsd: number): number {
  return Math.round(providerCostUsd * 100) / 100;
}
