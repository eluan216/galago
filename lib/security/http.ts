import { NextResponse } from "next/server";

/** JSON error without leaking internal exception text to clients. */
export function apiError(
  status: number,
  error: string,
  extra?: Record<string, unknown>
) {
  return NextResponse.json({ error, ...extra }, { status });
}

export function logServerError(scope: string, err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error ? err.stack : undefined;
  console.error(`[${scope}]`, msg, stack || "");
}

/** Validate public http(s) target links for marketplace orders. */
export function validateTargetLink(raw: unknown): {
  ok: true;
  url: string;
} | { ok: false; error: string } {
  if (typeof raw !== "string" || !raw.trim()) {
    return { ok: false, error: "Target link is required" };
  }
  const text = raw.trim();
  if (text.length > 2000) {
    return { ok: false, error: "Target link is too long" };
  }
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    return { ok: false, error: "Target link must be a valid URL" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "Target link must use http or https" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "Target link host is not allowed" };
  }
  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".localhost") ||
    host === "0.0.0.0" ||
    host.startsWith("127.") ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    host.startsWith("169.254.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host === "::1" ||
    host === "[::1]" ||
    host === "metadata.google.internal"
  ) {
    return { ok: false, error: "Target link host is not allowed" };
  }
  return { ok: true, url: text };
}
