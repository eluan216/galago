/**
 * Launch product surface flags.
 * Unfinished channels stay off the primary nav until proven live.
 * Set NEXT_PUBLIC_FEATURE_ESIM=true / NEXT_PUBLIC_FEATURE_TELEGRAM=true to surface them.
 */

export function featureEsimEnabled() {
  return process.env.NEXT_PUBLIC_FEATURE_ESIM === "true";
}

export function featureTelegramEnabled() {
  return process.env.NEXT_PUBLIC_FEATURE_TELEGRAM === "true";
}

/** Demo credit UI — never show unless explicitly public-enabled (still API-blocked in prod). */
export function featureDemoCreditUi() {
  return process.env.NEXT_PUBLIC_DEMO_CREDIT === "true";
}
