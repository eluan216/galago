/** User-facing copy and sanitizers. Vendor names stay in admin/ops logs only. */

export const SERVICE_UNAVAILABLE =
  "Service is temporarily unavailable — please try again shortly.";

export const CATALOG_UNAVAILABLE =
  "Live catalogue is unavailable — showing saved services.";

const VENDOR_PATTERN =
  /smm24h\.com|smm[\s_-]*24h|theowlet\.com|theowlet|owlet|perfect\s*panel|perfectpanel/gi;

const PROVIDER_ERROR_PATTERN =
  /not enough funds|incorrect request|invalid api|api key|neworder|error_balance|funds/i;

export function containsVendorLeak(value: unknown): boolean {
  if (value == null) return false;
  const text = typeof value === "string" ? value : JSON.stringify(value);
  VENDOR_PATTERN.lastIndex = 0;
  return VENDOR_PATTERN.test(text);
}

/** Strip vendor tokens from catalogue titles shown to Galago users. */
export function sanitizeCatalogText(value: string): string {
  return value
    .replace(VENDOR_PATTERN, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/[·|/]+/g, " ")
    .replace(/\(\s*\)|\[\s*\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Map an upstream/provider failure to a calm Galago message.
 * Callers must log the original error separately.
 */
export function userFacingProviderError(raw?: unknown): string {
  if (typeof raw === "string" && raw.trim() && !containsVendorLeak(raw)) {
    if (PROVIDER_ERROR_PATTERN.test(raw)) return SERVICE_UNAVAILABLE;
  }
  return SERVICE_UNAVAILABLE;
}

export function userFacingErrorMessage(
  raw: unknown,
  fallback = SERVICE_UNAVAILABLE
): string {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  if (containsVendorLeak(raw) || PROVIDER_ERROR_PATTERN.test(raw)) {
    return SERVICE_UNAVAILABLE;
  }
  if (/owlet|theowlet|smm[\s_-]*24h|http\s*\d{3}|non-json/i.test(raw)) {
    return SERVICE_UNAVAILABLE;
  }
  return raw;
}

export function assertNoVendorLeak(value: unknown, label = "payload"): void {
  if (containsVendorLeak(value)) {
    throw new Error(`Vendor leak in ${label}`);
  }
}
