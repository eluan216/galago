import {
  GOOGLE_GIS_CONNECT_SRC,
  GOOGLE_GIS_FRAME_SRC,
  GOOGLE_GIS_SCRIPT_SRC,
  GOOGLE_GIS_STYLE_SRC,
} from "../auth/google-csp";

/**
 * Telegram's in-app browser and Telegram Web frame the real site.
 * frame-ancestors still blocks every other origin. X-Frame-Options is omitted
 * because DENY would override this and refuse Telegram's webview.
 *
 * Cross-Origin-Opener-Policy is same-origin-allow-popups so the Google
 * sign-in popup can return a credential when FedCM is unavailable. That
 * header does not change who may frame the site.
 */
export const TELEGRAM_FRAME_ANCESTORS =
  "'self' https://web.telegram.org https://*.telegram.org";

export const CROSS_ORIGIN_OPENER_POLICY = "same-origin-allow-popups";

const sharedSecurityHeaders = [
  { key: "X-DNS-Prefetch-Control", value: "on" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  { key: "Cross-Origin-Opener-Policy", value: CROSS_ORIGIN_OPENER_POLICY },
];

export function contentSecurityPolicy(
  frameAncestors: string = TELEGRAM_FRAME_ANCESTORS
): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' 'unsafe-eval' https://challenges.cloudflare.com ${GOOGLE_GIS_SCRIPT_SRC} ${GOOGLE_GIS_CONNECT_SRC}`,
    `style-src 'self' 'unsafe-inline' ${GOOGLE_GIS_STYLE_SRC}`,
    "img-src 'self' data: blob: https://*.supabase.co https://*.vercel-storage.com https://challenges.cloudflare.com",
    "font-src 'self' data:",
    `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.paystack.co https://api.nowpayments.io https://api-sandbox.nowpayments.io https://challenges.cloudflare.com ${GOOGLE_GIS_CONNECT_SRC}`,
    `frame-src https://challenges.cloudflare.com ${GOOGLE_GIS_FRAME_SRC}`,
    `child-src https://challenges.cloudflare.com ${GOOGLE_GIS_FRAME_SRC}`,
    "worker-src 'self' blob: https://challenges.cloudflare.com",
    `frame-ancestors ${frameAncestors}`,
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

export const securityHeaders = [
  ...sharedSecurityHeaders,
  {
    key: "Content-Security-Policy",
    value: contentSecurityPolicy(),
  },
];
