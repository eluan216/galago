import type { NextConfig } from "next";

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
];

function contentSecurityPolicy(frameAncestors: string, extraSources = ""): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' 'unsafe-eval' https://challenges.cloudflare.com${extraSources}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.supabase.co https://*.vercel-storage.com https://challenges.cloudflare.com",
    "font-src 'self' data:",
    `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.paystack.co https://api.nowpayments.io https://api-sandbox.nowpayments.io https://challenges.cloudflare.com${extraSources}`,
    "frame-src https://challenges.cloudflare.com",
    "child-src https://challenges.cloudflare.com",
    "worker-src 'self' blob: https://challenges.cloudflare.com",
    `frame-ancestors ${frameAncestors}`,
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

const securityHeaders = [
  ...sharedSecurityHeaders,
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Content-Security-Policy",
    value: contentSecurityPolicy("'none'"),
  },
];

/** Telegram opens the Mini App in a webview. The rest of the site stays unframeable. */
const telegramAppHeaders = [
  ...sharedSecurityHeaders,
  {
    key: "Content-Security-Policy",
    value: contentSecurityPolicy(
      "https://web.telegram.org https://*.telegram.org",
      " https://telegram.org"
    ),
  },
];

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [{ protocol: "https", hostname: "**.supabase.co" }],
  },
  async headers() {
    return [
      {
        source: "/telegram-app",
        headers: telegramAppHeaders,
      },
      {
        source: "/((?!telegram-app$).*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
