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
