/**
 * Launch product surface flags.
 * Unfinished channels stay off the primary nav until proven live.
 * Set NEXT_PUBLIC_FEATURE_ESIM=true / NEXT_PUBLIC_FEATURE_TELEGRAM=true to surface them.
 *
 * eSIM purchases also require the server kill-switch ESIM_ACCESS_PURCHASES_ENABLED=true.
 * Either flag alone keeps the purchase API off, so a public nav flag cannot charge wallets
 * before provider approval.
 */

export function featureEsimEnabled() {
  return process.env.NEXT_PUBLIC_FEATURE_ESIM === "true";
}

export function featureTelegramEnabled() {
  return process.env.NEXT_PUBLIC_FEATURE_TELEGRAM === "true";
}

/** True only when the public surface and the server purchase switch are both on. */
export function esimPurchasesEnabled() {
  return (
    featureEsimEnabled() &&
    process.env.ESIM_ACCESS_PURCHASES_ENABLED === "true"
  );
}

/** Demo credit UI — never show unless explicitly public-enabled (still API-blocked in prod). */
export function featureDemoCreditUi() {
  return process.env.NEXT_PUBLIC_DEMO_CREDIT === "true";
}
