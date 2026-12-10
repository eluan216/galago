import { NextResponse, type NextRequest } from "next/server";
import { guardAuthAttempt } from "@/lib/auth-guard";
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
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) return apiError(400, error.message);
    return res;
  } catch (err) {
    logServerError("auth/signin", err);
    return apiError(500, "Could not sign in. Try again.");
  }
}
