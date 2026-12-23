import { NextResponse, type NextRequest } from "next/server";
import { guardAuthAttempt } from "@/lib/auth-guard";
import {
  RESEND_CONFIRMATION_SENT,
  normalizeAuthEmail,
  signupConfirmationRedirectTo,
} from "@/lib/auth/email";
import { publicAppUrl } from "@/lib/auth/origin";
import { apiError, logServerError } from "@/lib/security/http";
import { createRouteClient } from "@/lib/supabase/route";

/**
 * Resend a signup confirmation email. The response does not reveal whether
 * the address belongs to an unconfirmed account.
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
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: {
        emailRedirectTo: signupConfirmationRedirectTo(publicAppUrl(req)),
      },
    });
    if (error) {
      logServerError("auth/resend-confirmation", error);
    }
    return NextResponse.json({ ok: true, message: RESEND_CONFIRMATION_SENT });
  } catch (err) {
    logServerError("auth/resend-confirmation", err);
    return apiError(500, "Could not send the confirmation email. Try again.");
  }
}
