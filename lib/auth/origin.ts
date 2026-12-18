/**
 * Public origin helpers for auth redirects and email links.
 *
 * Signup and password-reset emails prefer NEXT_PUBLIC_APP_URL so the link
 * opens the deployed site. The callback itself stays on the host that
 * received the request, honoring Vercel's forwarded headers.
 */

type OriginRequest = {
  headers: Headers;
  url?: string;
  nextUrl?: { origin: string };
};

function trimOrigin(value: string): string {
  return value.replace(/\/+$/, "");
}

function originFromHeaders(req: OriginRequest): string | null {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!host) return null;
  const proto = req.headers.get("x-forwarded-proto") ?? "https";
  return trimOrigin(`${proto}://${host}`);
}

/** Origin used in confirmation and password-reset emails. */
export function publicAppUrl(req: OriginRequest): string {
  const fromEnv = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (fromEnv) return trimOrigin(fromEnv);
  const fromHeaders = originFromHeaders(req);
  if (fromHeaders) return fromHeaders;
  if (req.nextUrl?.origin) return trimOrigin(req.nextUrl.origin);
  if (req.url) return trimOrigin(new URL(req.url).origin);
  return "";
}

/** Origin of the incoming callback request, for post-auth redirects. */
export function requestOrigin(req: OriginRequest): string {
  const fromHeaders = originFromHeaders(req);
  if (fromHeaders) return fromHeaders;
  if (req.url) return trimOrigin(new URL(req.url).origin);
  if (req.nextUrl?.origin) return trimOrigin(req.nextUrl.origin);
  return "";
}
