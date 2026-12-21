import {
  galagoOrderTotalKobo,
  offerOrderTotalKobo,
  type PricedOfferRow,
} from "@/lib/marketplace/pricing";

/** Whole-kobo amounts. Always show kobo so ₦0.50 is not rounded to ₦0 or ₦1. */
export function formatNairaKobo(kobo: number): string {
  const amount = Number.isFinite(kobo) ? kobo : 0;
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount / 100);
}

/** Per-unit rates can be fractional kobo (numeric(14,4)). */
export function formatUnitNaira(rateKobo: number | string): string {
  const rate = Number(rateKobo);
  if (!Number.isFinite(rate)) return "—";
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  }).format(rate / 100);
}

/**
 * Same hold as hold_order(). Pass an offer row to price USD offers with the
 * markup + minimum-profit formula; a bare NGN rate uses the legacy formula
 * (provider NGN cost plus the silent flat profit).
 */
export function orderHoldKobo(
  rateOrOffer: number | string | null | undefined | PricedOfferRow,
  quantity: number,
  serviceType = "Default"
): number | null {
  if (rateOrOffer && typeof rateOrOffer === "object") {
    const total = offerOrderTotalKobo(
      { ...rateOrOffer, service_type: rateOrOffer.service_type ?? serviceType },
      quantity
    );
    return total > 0 ? total : null;
  }
  const total = galagoOrderTotalKobo({
    rateNgn: rateOrOffer ?? 0,
    quantity,
    serviceType,
  });
  return total > 0 ? total : null;
}

/** Naira held for 1,000 units, using the same rounding as hold_order(). */
export function perThousandKobo(
  rateKobo: number | string | null | undefined
): number | null {
  return orderHoldKobo(rateKobo, 1000);
}

function koboToTenThousandths(
  rateKobo: number | string | null | undefined
): number | null {
  if (rateKobo == null) return null;
  const text = String(rateKobo).trim();
  const match = text.match(/^(\d{1,10})(?:\.(\d{1,8}))?$/);
  if (!match?.[1]) return null;
  const fraction = match[2] || "";
  const firstFour = fraction.padEnd(4, "0").slice(0, 4);
  let units = Number(match[1]) * 10_000 + Number(firstFour || "0");
  const remainder = fraction.slice(4);
  if (remainder && remainder[0]! >= "5") units += 1;
  if (!Number.isSafeInteger(units) || units <= 0) return null;
  return units;
}

export function clipText(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  if (max <= 1) return chars.slice(0, max).join("");
  return `${chars.slice(0, max - 1).join("")}…`;
}

export function plainText(value: string, max = 300): string {
  const cleaned = value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return clipText(cleaned, max);
}

export function formatStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-NG", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
