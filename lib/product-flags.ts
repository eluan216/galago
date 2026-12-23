/**
 * Launch product surface flags.
 * Unfinished channels stay off the primary nav until proven live.
 * Set NEXT_PUBLIC_FEATURE_ESIM=true to surface eSIM.
 * Set NEXT_PUBLIC_FEATURE_VERIFICATIONS=true to surface US Number Verifications.
 * Telegram is live unless NEXT_PUBLIC_FEATURE_TELEGRAM=false.
 */

export function featureEsimEnabled() {
  return process.env.NEXT_PUBLIC_FEATURE_ESIM === "true";
}

export function featureVerificationsEnabled() {
  return process.env.NEXT_PUBLIC_FEATURE_VERIFICATIONS === "true";
}

export function featureTelegramEnabled() {
  return process.env.NEXT_PUBLIC_FEATURE_TELEGRAM !== "false";
}

/** Demo credit UI — never show unless explicitly public-enabled (still API-blocked in prod). */
export function featureDemoCreditUi() {
  return process.env.NEXT_PUBLIC_DEMO_CREDIT === "true";
}
