/**
 * Server-side guard for email sign-in and sign-up.
 * The check runs inside our own route, so a client that skips the widget
 * still cannot sign in.
 */

import { NextResponse, type NextRequest } from "next/server";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimitDurable } from "@/lib/security/rate-limit";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Returns an error response when the attempt must stop, or null to continue.
 * Without TURNSTILE_SECRET_KEY (local dev, preview) only the rate limits run.
 */
export async function guardAuthAttempt(
  req: NextRequest,
  token: string,
  email: string
): Promise<NextResponse | null> {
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

  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return null;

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
    return null;
  } catch (err) {
    logServerError("auth/turnstile", err);
    return apiError(502, "Could not check the bot test. Try again.");
  }
}
