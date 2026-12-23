import { NextResponse, type NextRequest } from "next/server";
import { guardAuthAttempt } from "@/lib/auth-guard";
import {
  MAGIC_LINK_SENT,
  magicLinkRedirectTo,
  normalizeAuthEmail,
} from "@/lib/auth/email";
import { publicAppUrl } from "@/lib/auth/origin";
import { apiError, logServerError } from "@/lib/security/http";
import { createRouteClient } from "@/lib/supabase/route";

/**
 * Send a magic-link sign-in email. Existing accounts only: this does not
 * create a user. The response does not reveal whether the email is registered.
 */
export async function POST(req: NextRequest) {
  let body: { email?: unknown; token?: unknown; next?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return apiError(400, "Invalid request");
  }

  const email = normalizeAuthEmail(body.email);
  const token = typeof body.token === "string" ? body.token.trim() : "";
  const next = typeof body.next === "string" ? body.next : undefined;

  if (!email) return apiError(400, "Enter your email.");

  const blocked = await guardAuthAttempt(req, token, email);
  if (blocked) return blocked;

  try {
    const carrier = new NextResponse(null);
    const supabase = createRouteClient(req, carrier);
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: false,
        emailRedirectTo: magicLinkRedirectTo(publicAppUrl(req), next),
      },
    });
    if (error) {
      logServerError("auth/magic-link", error);
    }
    return NextResponse.json({ ok: true, message: MAGIC_LINK_SENT });
  } catch (err) {
    logServerError("auth/magic-link", err);
    return apiError(500, "Could not send the sign-in link. Try again.");
  }
}
