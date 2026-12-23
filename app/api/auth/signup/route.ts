import { NextResponse, type NextRequest } from "next/server";
import { guardAuthAttempt } from "@/lib/auth-guard";
import { friendlyAuthError } from "@/lib/auth/errors";
import { signupConfirmationRedirectTo } from "@/lib/auth/email";
import { publicAppUrl } from "@/lib/auth/origin";
import { validateStrongPassword } from "@/lib/auth/password";
import { apiError, logServerError } from "@/lib/security/http";
import { createRouteClient } from "@/lib/supabase/route";

/**
 * Email sign-up. The bot check and rate limits run here, server side, so a
 * client cannot create an account without passing them.
 */
export async function POST(req: NextRequest) {
  let body: {
    email?: unknown;
    password?: unknown;
    fullName?: unknown;
    token?: unknown;
    acceptedTerms?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return apiError(400, "Invalid request");
  }

  const email =
    typeof body.email === "string"
      ? body.email.trim().toLowerCase().slice(0, 320)
      : "";
  const password = typeof body.password === "string" ? body.password : "";
  const fullName =
    typeof body.fullName === "string" ? body.fullName.trim().slice(0, 120) : "";
  const token = typeof body.token === "string" ? body.token.trim() : "";

  if (!email || !password) return apiError(400, "Enter your email and password.");
  if (body.acceptedTerms !== true) {
    return apiError(400, "Accept the terms and privacy policy to create an account.");
  }

  const strong = validateStrongPassword(password);
  if (!strong.ok) return apiError(400, strong.error);

  const blocked = await guardAuthAttempt(req, token, email);
  if (blocked) return blocked;

  try {
    const carrier = new NextResponse(null);
    const supabase = createRouteClient(req, carrier);
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName },
        emailRedirectTo: signupConfirmationRedirectTo(publicAppUrl(req)),
      },
    });
    if (error) {
      logServerError("auth/signup", error);
      const friendly = friendlyAuthError(
        error,
        "Could not create the account. Try again."
      );
      return apiError(400, friendly.message, friendly.code ? { code: friendly.code } : undefined);
    }

    const res = NextResponse.json({ ok: true, needsConfirmation: !data.session });
    carrier.cookies.getAll().forEach((cookie) => res.cookies.set(cookie));
    return res;
  } catch (err) {
    logServerError("auth/signup", err);
    return apiError(500, "Could not create the account. Try again.");
  }
}
