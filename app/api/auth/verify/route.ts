import { NextResponse, type NextRequest } from "next/server";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimitDurable } from "@/lib/security/rate-limit";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Checks the Turnstile token for sign-in and sign-up, and rate limits the
 * attempts. Without TURNSTILE_SECRET_KEY (local dev, preview) the check is
 * skipped so those environments keep working.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return NextResponse.json({ ok: true, skipped: true });

  let body: { token?: unknown; email?: unknown };
  try {
    body = (await req.json()) as { token?: unknown; email?: unknown };
  } catch {
    return apiError(400, "Invalid request");
  }

  const token = typeof body.token === "string" ? body.token.trim() : "";
  const email =
    typeof body.email === "string"
      ? body.email.trim().toLowerCase().slice(0, 320)
      : "";

  const ipLimit = await rateLimitDurable(
    `auth-ip:${clientKey(req)}`,
    10,
    60_000
  );
  if (!ipLimit.ok) {
    return apiError(429, "Too many attempts. Wait a minute and try again.", {
      retryAfterSec: ipLimit.retryAfterSec,
    });
  }

  if (email) {
    const emailLimit = await rateLimitDurable(
      `auth-email:${email}`,
      5,
      10 * 60_000
    );
    if (!emailLimit.ok) {
      return apiError(
        429,
        "Too many attempts for this account. Wait a few minutes and try again.",
        { retryAfterSec: emailLimit.retryAfterSec }
      );
    }
  }

  if (!token) return apiError(400, "Complete the bot check.");

  try {
    const form = new FormData();
    form.append("secret", secret);
    form.append("response", token);
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (ip) form.append("remoteip", ip);

    const res = await fetch(VERIFY_URL, {
      method: "POST",
      body: form,
      cache: "no-store",
    });
    const data = (await res.json()) as { success?: boolean };
    if (!data.success) return apiError(400, "Bot check failed. Try again.");
    return NextResponse.json({ ok: true });
  } catch (err) {
    logServerError("auth/turnstile", err);
    return apiError(502, "Could not check the bot test. Try again.");
  }
}
