/**
 * USD → NGN conversion for SMM marketplace pricing.
 *
 * Live rate: https://open.er-api.com/v6/latest/USD (4s timeout, 1h in-memory
 * cache). The live rate gets a +SMM_FX_BUFFER_PERCENT margin (default 2%) so a
 * naira slide between syncs does not eat Galago's profit. If the live source is
 * unreachable, or SMM_USE_FIXED_FX=true, the fixed SMM_USD_NGN_RATE (fallback
 * USDT_NGN_RATE, default 1600) is used without a buffer.
 */

export const DEFAULT_USD_NGN_RATE = 1600;
export const DEFAULT_FX_BUFFER_PERCENT = 2;
export const FX_CACHE_MS = 60 * 60 * 1000;
export const FX_TIMEOUT_MS = 4000;
export const LIVE_FX_URL = "https://open.er-api.com/v6/latest/USD";

type Env = Record<string, string | undefined>;

export type FxQuote = {
  /** NGN per 1 USD actually used for pricing (buffer applied for live). */
  rate: number;
  /** Raw market rate before the buffer (same as rate for fixed). */
  marketRate: number;
  source: "live" | "fixed";
  bufferPercent: number;
};

function envNumber(env: Env, name: string): number | null {
  const raw = env[name];
  if (raw == null || raw.trim() === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export function fixedUsdNgnRate(env: Env = process.env): number {
  for (const name of ["SMM_USD_NGN_RATE", "USDT_NGN_RATE"]) {
    const value = envNumber(env, name);
    if (value != null && value > 0) return value;
  }
  return DEFAULT_USD_NGN_RATE;
}

export function fxBufferPercent(env: Env = process.env): number {
  const value = envNumber(env, "SMM_FX_BUFFER_PERCENT");
  if (value == null || value < 0 || value > 50) return DEFAULT_FX_BUFFER_PERCENT;
  return value;
}

export function useFixedFx(env: Env = process.env): boolean {
  return (env.SMM_USE_FIXED_FX || "").trim().toLowerCase() === "true";
}

/** Round an FX rate to 4 decimals (catalog_sync.fx_rate is numeric(14,4)). */
export function roundFxRate(rate: number): number {
  return Math.round(rate * 10_000) / 10_000;
}

export function fixedFxQuote(env: Env = process.env): FxQuote {
  const rate = fixedUsdNgnRate(env);
  return { rate, marketRate: rate, source: "fixed", bufferPercent: 0 };
}

let cache: { quote: FxQuote; at: number; buffer: number } | null = null;

export function clearFxCache(): void {
  cache = null;
}

async function fetchLiveUsdNgn(
  fetchImpl: typeof fetch,
  timeoutMs: number
): Promise<number | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(LIVE_FX_URL, {
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      result?: string;
      rates?: Record<string, unknown>;
    };
    if (data.result && data.result !== "success") return null;
    const rate = Number(data.rates?.NGN);
    // Sanity bounds: reject nonsense values from a broken upstream.
    if (!Number.isFinite(rate) || rate < 100 || rate > 100_000) return null;
    return rate;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getUsdNgnRate(
  options: {
    env?: Env;
    fetchImpl?: typeof fetch;
    now?: number;
    timeoutMs?: number;
  } = {}
): Promise<FxQuote> {
  const env = options.env ?? process.env;
  if (useFixedFx(env)) return fixedFxQuote(env);

  const now = options.now ?? Date.now();
  const buffer = fxBufferPercent(env);
  if (
    cache &&
    cache.buffer === buffer &&
    now - cache.at >= 0 &&
    now - cache.at < FX_CACHE_MS
  ) {
    return cache.quote;
  }

  const live = await fetchLiveUsdNgn(
    options.fetchImpl ?? fetch,
    options.timeoutMs ?? FX_TIMEOUT_MS
  );
  if (live == null) return fixedFxQuote(env);

  const quote: FxQuote = {
    rate: roundFxRate(live * (1 + buffer / 100)),
    marketRate: live,
    source: "live",
    bufferPercent: buffer,
  };
  cache = { quote, at: now, buffer };
  return quote;
}
