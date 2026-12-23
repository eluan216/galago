import { NextResponse, type NextRequest } from "next/server";
import { guardAuthAttempt } from "@/lib/auth-guard";
import { friendlyAuthError } from "@/lib/auth/errors";
import { apiError, logServerError } from "@/lib/security/http";
import { createRouteClient } from "@/lib/supabase/route";

/**
 * Email sign-in. The bot check and rate limits run here, server side, so a
 * client cannot sign in without passing them.
 */
export async function POST(req: NextRequest) {
  let body: { email?: unknown; password?: unknown; token?: unknown };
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
  const token = typeof body.token === "string" ? body.token.trim() : "";

  if (!email || !password) return apiError(400, "Enter your email and password.");

  const blocked = await guardAuthAttempt(req, token, email);
  if (blocked) return blocked;

  try {
    const res = NextResponse.json({ ok: true });
    const supabase = createRouteClient(req, res);
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) {
      // Strengthened project policy can warn on an otherwise valid sign-in.
      // Existing users must still get in with their current password.
      const weak =
        error.name === "AuthWeakPasswordError" ||
        /weak.?password/i.test(error.message);
      if (weak && data.session) return res;
      logServerError("auth/signin", error);
      const friendly = friendlyAuthError(error, "Could not sign in. Try again.");
      return apiError(400, friendly.message, friendly.code ? { code: friendly.code } : undefined);
    }
    return res;
  } catch (err) {
    logServerError("auth/signin", err);
    return apiError(500, "Could not sign in. Try again.");
  }
}
