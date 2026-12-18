import { NextResponse, type NextRequest } from "next/server";
import { guardAuthAttempt } from "@/lib/auth-guard";
import {
  FORGOT_PASSWORD_SENT,
  normalizeAuthEmail,
  passwordResetRedirectTo,
} from "@/lib/auth/email";
import { publicAppUrl } from "@/lib/auth/origin";
import { apiError, logServerError } from "@/lib/security/http";
import { createRouteClient } from "@/lib/supabase/route";

/**
 * Request a password-reset email. The bot check and rate limits run here,
 * matching sign-in and sign-up. The response does not reveal whether the
 * email belongs to an account.
 */
export async function POST(req: NextRequest) {
  let body: { email?: unknown; token?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return apiError(400, "Invalid request");
  }

  const email = normalizeAuthEmail(body.email);
  const token = typeof body.token === "string" ? body.token.trim() : "";

  if (!email) return apiError(400, "Enter your email.");

  const blocked = await guardAuthAttempt(req, token, email);
  if (blocked) return blocked;

  try {
    const carrier = new NextResponse(null);
    const supabase = createRouteClient(req, carrier);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: passwordResetRedirectTo(publicAppUrl(req)),
    });
    if (error) {
      logServerError("auth/forgot-password", error);
    }
    return NextResponse.json({ ok: true, message: FORGOT_PASSWORD_SENT });
  } catch (err) {
    logServerError("auth/forgot-password", err);
    return apiError(500, "Could not send the reset email. Try again.");
  }
}
