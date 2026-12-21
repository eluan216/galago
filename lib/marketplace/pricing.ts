/**
 * Galago marketplace pricing.
 *
 * Provider rates are already NGN. Default-style services quote NGN per 1,000
 * units. Package and Custom Comments Package quote a fixed NGN package price.
 * Every order adds a silent flat profit (default ₦1,000). Users only ever see
 * the Galago total.
 */

export const DEFAULT_ORDER_PROFIT_NGN = 1000;
export const RATE_SCALE = BigInt(1_000_000); // millionths of a naira

const PACKAGE_TYPES = new Set([
  "package",
  "custom comments package",
]);

export type PricingServiceType = string;

export function orderProfitNgn(
  env: Record<string, string | undefined> = process.env
): number {
  const raw = env.GALAGO_ORDER_PROFIT_NGN;
  if (raw == null || raw.trim() === "") return DEFAULT_ORDER_PROFIT_NGN;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return DEFAULT_ORDER_PROFIT_NGN;
  return value;
}

export function orderProfitKobo(
  env: Record<string, string | undefined> = process.env
): number {
  const kobo = Math.round(orderProfitNgn(env) * 100);
  return Number.isSafeInteger(kobo) && kobo >= 0 ? kobo : DEFAULT_ORDER_PROFIT_NGN * 100;
}

export function isPackageServiceType(type: string | null | undefined): boolean {
  return PACKAGE_TYPES.has((type || "").trim().toLowerCase());
}

/** Parse a decimal NGN rate into millionths of a naira. */
export function parseRateMillionths(
  raw: string | number | null | undefined
): bigint | null {
  if (raw == null) return null;
  const text = String(raw).trim();
  const match = text.match(/^(\d{1,12})(?:\.(\d{1,8}))?$/);
  if (!match?.[1]) return null;
  const whole = BigInt(match[1]);
  const fraction = (match[2] || "").padEnd(6, "0").slice(0, 6);
  const millionths = whole * RATE_SCALE + BigInt(fraction || "0");
  return millionths > BigInt(0) ? millionths : null;
}

function ceilDiv(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= BigInt(0)) return BigInt(0);
  return (numerator + denominator - BigInt(1)) / denominator;
}

function asSafeKobo(value: bigint): number {
  if (value <= BigInt(0)) return 0;
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) return 0;
  return Number(value);
}

/**
 * Vendor cost in kobo.
 * Per-thousand: ceil(quantity * rate_ngn * 100 / 1000)
 * Package: ceil(rate_ngn * 100)
 */
export function vendorCostKobo(input: {
  rateNgn: string | number;
  quantity: number;
  serviceType?: string | null;
}): number {
  const rate = parseRateMillionths(input.rateNgn);
  if (rate == null) return 0;

  if (isPackageServiceType(input.serviceType)) {
    // rate_millionths / 1e6 * 100 kobo = rate_millionths / 10_000
    return asSafeKobo(ceilDiv(rate, BigInt(10_000)));
  }

  if (
    !Number.isInteger(input.quantity) ||
    input.quantity < 1 ||
    input.quantity > 1_000_000_000
  ) {
    return 0;
  }

  // ceil(qty * rate_ngn * 100 / 1000) = ceil(qty * rate_millionths / 10_000_000)
  const numerator = BigInt(input.quantity) * rate;
  return asSafeKobo(ceilDiv(numerator, BigInt(10_000_000)));
}

export function galagoOrderTotalKobo(input: {
  rateNgn: string | number;
  quantity: number;
  serviceType?: string | null;
  profitKobo?: number;
}): number {
  const vendor = vendorCostKobo(input);
  if (vendor <= 0) return 0;
  const profit =
    input.profitKobo == null ? orderProfitKobo() : input.profitKobo;
  if (!Number.isSafeInteger(profit) || profit < 0) return 0;
  const total = vendor + profit;
  return Number.isSafeInteger(total) ? total : 0;
}

/** Partial delivery keeps the silent order profit and refunds unused vendor cost. */
export function partialChargeKobo(input: {
  rateNgn: string | number;
  orderedQty: number;
  deliveredQty: number;
  serviceType?: string | null;
  heldKobo: number;
  profitKobo?: number;
}): { chargeKobo: number; refundKobo: number } {
  const held = Math.max(0, Math.floor(input.heldKobo));
  const delivered = Math.min(
    Math.max(0, Math.floor(input.deliveredQty)),
    Math.max(0, Math.floor(input.orderedQty))
  );
  if (delivered <= 0) {
    return { chargeKobo: 0, refundKobo: held };
  }
  if (delivered >= input.orderedQty) {
    return { chargeKobo: held, refundKobo: 0 };
  }
  const deliveredTotal = galagoOrderTotalKobo({
    rateNgn: input.rateNgn,
    quantity: delivered,
    serviceType: input.serviceType,
    profitKobo: input.profitKobo,
  });
  const charge = Math.min(held, Math.max(0, deliveredTotal));
  return { chargeKobo: charge, refundKobo: Math.max(0, held - charge) };
}

export function startingTotalKobo(input: {
  rateNgn: string | number;
  minQty: number;
  serviceType?: string | null;
  profitKobo?: number;
}): number {
  const quantity = isPackageServiceType(input.serviceType)
    ? 1
    : Math.max(1, input.minQty);
  return galagoOrderTotalKobo({
    rateNgn: input.rateNgn,
    quantity,
    serviceType: input.serviceType,
    profitKobo: input.profitKobo,
  });
}

/* -------------------------------------------------------------------------
 * USD-canonical pricing (smm24h.com).
 *
 * smm24h.com quotes `rate` in USD: per 1,000 units for quantity-based types,
 * or a flat package price for Package / Custom Comments Package.
 *
 *   providerCostUsd  = package ? rateUsd : billedQty * rateUsd / 1000
 *   profitUsd        = max(providerCostUsd * markup% / 100, minProfitUsd)
 *   totalUsd         = providerCostUsd + profitUsd
 *   totalNgn         = ceil(totalUsd * fxRate)          (whole naira)
 *
 * The same arithmetic runs inside hold_order() for offers that carry rate_usd,
 * using the pricing snapshot stored on the offer (metadata.pricing).
 * ---------------------------------------------------------------------- */

export const DEFAULT_SMM_MARKUP_PERCENT = 35;
export const DEFAULT_SMM_MIN_PROFIT_USD = 0.25;
export const USD_PRICING_MODEL = "usd_markup_v1";

type EnvRecord = Record<string, string | undefined>;

export type UsdPricingConfig = {
  markupPercent: number;
  minProfitUsd: number;
  fxRate: number;
};

/** Snapshot persisted on offers.metadata.pricing and orders.metadata.pricing. */
export type UsdPricingSnapshot = UsdPricingConfig & {
  model: typeof USD_PRICING_MODEL;
  providerRateUsd: number;
};

export function smmMarkupPercent(env: EnvRecord = process.env): number {
  const raw = env.SMM_MARKUP_PERCENT;
  if (raw == null || raw.trim() === "") return DEFAULT_SMM_MARKUP_PERCENT;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > 1000) {
    return DEFAULT_SMM_MARKUP_PERCENT;
  }
  return value;
}

export function smmMinProfitUsd(env: EnvRecord = process.env): number {
  const raw = env.SMM_MIN_PROFIT_USD;
  if (raw == null || raw.trim() === "") return DEFAULT_SMM_MIN_PROFIT_USD;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > 10_000) {
    return DEFAULT_SMM_MIN_PROFIT_USD;
  }
  return value;
}

function positiveNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function nonNegativeNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function roundUsd(value: number, decimals = 6): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

/** Provider cost in USD for a billed quantity (or one package). */
export function providerCostUsd(input: {
  rateUsd: string | number;
  billedQuantity: number;
  serviceType?: string | null;
}): number {
  const rate = positiveNumber(input.rateUsd);
  if (rate == null) return 0;
  if (isPackageServiceType(input.serviceType)) return rate;
  const qty = input.billedQuantity;
  if (!Number.isInteger(qty) || qty < 1 || qty > 1_000_000_000) return 0;
  return (qty * rate) / 1000;
}

export type UsdOrderPrice = {
  totalUsd: number;
  providerCostUsd: number;
  profitUsd: number;
  fxRate: number;
  totalNgn: number;
  providerCostNgn: number;
  profitNgn: number;
  totalKobo: number;
  markupPercent: number;
  minProfitUsd: number;
};

/**
 * Customer price for a USD-rated offer.
 * NGN total is rounded UP to a whole naira; kobo = totalNgn * 100.
 */
export function priceUsdOrder(input: {
  rateUsd: string | number;
  billedQuantity: number;
  serviceType?: string | null;
  markupPercent?: number;
  minProfitUsd?: number;
  fxRate: number;
}): UsdOrderPrice | null {
  const fx = positiveNumber(input.fxRate);
  if (fx == null) return null;
  const markup = nonNegativeNumber(input.markupPercent) ?? smmMarkupPercent();
  const minProfit = nonNegativeNumber(input.minProfitUsd) ?? smmMinProfitUsd();
  const cost = providerCostUsd(input);
  if (!(cost > 0)) return null;

  const profit = Math.max((cost * markup) / 100, minProfit);
  const totalUsd = cost + profit;
  // Guard against binary floating point pushing an exact integer over.
  const totalNgn = Math.ceil(totalUsd * fx - 1e-7);
  if (!Number.isSafeInteger(totalNgn) || totalNgn <= 0) return null;
  const providerCostNgn = roundUsd(cost * fx, 2);
  return {
    totalUsd: roundUsd(totalUsd),
    providerCostUsd: roundUsd(cost, 8),
    profitUsd: roundUsd(profit),
    fxRate: fx,
    totalNgn,
    providerCostNgn,
    profitNgn: roundUsd(totalNgn - providerCostNgn, 2),
    totalKobo: totalNgn * 100,
    markupPercent: markup,
    minProfitUsd: minProfit,
  };
}

/** Starting (minimum) order price for catalogue cards. */
export function startingUsdOrderPrice(input: {
  rateUsd: string | number;
  minQty: number;
  serviceType?: string | null;
  markupPercent?: number;
  minProfitUsd?: number;
  fxRate: number;
}): UsdOrderPrice | null {
  const billedQuantity = isPackageServiceType(input.serviceType)
    ? 1
    : Math.max(1, Math.floor(input.minQty) || 1);
  return priceUsdOrder({ ...input, billedQuantity });
}

export function buildUsdPricingSnapshot(input: {
  providerRateUsd: number;
  markupPercent: number;
  minProfitUsd: number;
  fxRate: number;
}): UsdPricingSnapshot {
  return {
    model: USD_PRICING_MODEL,
    providerRateUsd: input.providerRateUsd,
    markupPercent: input.markupPercent,
    minProfitUsd: input.minProfitUsd,
    fxRate: input.fxRate,
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

/**
 * Read the USD pricing snapshot from an offer row. Returns null for legacy
 * NGN-priced offers (no rate_usd), which keep the old flat-profit formula.
 */
export function offerUsdPricing(offer: {
  rate_usd?: unknown;
  metadata?: unknown;
}): UsdPricingSnapshot | null {
  const meta = asRecord(offer.metadata);
  const snap = asRecord(meta.pricing);
  const providerRateUsd =
    positiveNumber(offer.rate_usd) ??
    positiveNumber(snap.providerRateUsd) ??
    positiveNumber(meta.provider_rate_usd);
  if (providerRateUsd == null) return null;
  const fxRate = positiveNumber(snap.fxRate) ?? positiveNumber(meta.fx_rate);
  if (fxRate == null) return null;
  return {
    model: USD_PRICING_MODEL,
    providerRateUsd,
    markupPercent: nonNegativeNumber(snap.markupPercent) ?? smmMarkupPercent(),
    minProfitUsd: nonNegativeNumber(snap.minProfitUsd) ?? smmMinProfitUsd(),
    fxRate,
  };
}

export function formatUsd(value: number): string {
  const n = Number.isFinite(value) ? value : 0;
  const digits = n !== 0 && Math.abs(n) < 0.01 ? 4 : 2;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n);
}


export type PricedOfferRow = {
  rate_ngn?: unknown;
  rate_usd?: unknown;
  metadata?: unknown;
  min_qty?: unknown;
  service_type?: unknown;
};

/**
 * Order total in kobo for an offer row, using USD markup pricing when the
 * offer carries a USD rate and the legacy NGN + flat profit formula otherwise.
 * Mirrors hold_order().
 */
export function offerOrderTotalKobo(
  offer: PricedOfferRow,
  billedQuantity: number
): number {
  const serviceType =
    typeof offer.service_type === 'string' && offer.service_type
      ? offer.service_type
      : 'Default';
  const usd = offerUsdPricing(offer);
  if (usd) {
    const price = priceUsdOrder({
      rateUsd: usd.providerRateUsd,
      billedQuantity,
      serviceType,
      markupPercent: usd.markupPercent,
      minProfitUsd: usd.minProfitUsd,
      fxRate: usd.fxRate,
    });
    return price ? price.totalKobo : 0;
  }
  return galagoOrderTotalKobo({
    rateNgn: (offer.rate_ngn as string | number | null) || 0,
    quantity: billedQuantity,
    serviceType,
  });
}

/** Starting total in kobo for an offer row (USD or legacy pricing). */
export function offerStartingTotalKobo(offer: PricedOfferRow): number {
  const serviceType =
    typeof offer.service_type === 'string' && offer.service_type
      ? offer.service_type
      : 'Default';
  const minQty = Number(offer.min_qty) || 1;
  const quantity = isPackageServiceType(serviceType) ? 1 : Math.max(1, minQty);
  return offerOrderTotalKobo(offer, quantity);
}

/** Starting total in USD for an offer row, or null for legacy NGN offers. */
export function offerStartingTotalUsd(offer: PricedOfferRow): number | null {
  const usd = offerUsdPricing(offer);
  if (!usd) return null;
  const serviceType =
    typeof offer.service_type === 'string' && offer.service_type
      ? offer.service_type
      : 'Default';
  const price = startingUsdOrderPrice({
    rateUsd: usd.providerRateUsd,
    minQty: Number(offer.min_qty) || 1,
    serviceType,
    markupPercent: usd.markupPercent,
    minProfitUsd: usd.minProfitUsd,
    fxRate: usd.fxRate,
  });
  return price ? price.totalUsd : null;
}
