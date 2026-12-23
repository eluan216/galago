import { NextResponse, type NextRequest } from "next/server";
import { friendlyAuthError } from "@/lib/auth/errors";
import { validateNewPassword } from "@/lib/auth/email";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimitDurable } from "@/lib/security/rate-limit";
import { createRouteClient } from "@/lib/supabase/route";

/**
 * Set a new password for the signed-in recovery or invite session.
 * The user must already be authenticated by `/auth/callback`.
 */
export async function POST(req: NextRequest) {
  let body: { password?: unknown; confirmPassword?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return apiError(400, "Invalid request");
  }

  const checked = validateNewPassword(body.password, body.confirmPassword);
  if (!checked.ok) return apiError(400, checked.error);

  const ipLimit = await rateLimitDurable(
    `auth-reset-ip:${clientKey(req)}`,
    10,
    60_000
  );
  if (!ipLimit.ok) {
    return apiError(429, "Too many attempts. Wait a minute and try again.", {
      retryAfterSec: ipLimit.retryAfterSec,
    });
  }

  try {
    const res = NextResponse.json({ ok: true });
    const supabase = createRouteClient(req, res);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return apiError(401, "This reset link is invalid or has expired.");
    }

    const { error } = await supabase.auth.updateUser({
      password: checked.password,
    });
    if (error) {
      logServerError("auth/reset-password", error);
      return apiError(
        400,
        friendlyAuthError(error, "Could not update the password. Try again.")
          .message
      );
    }
    return res;
  } catch (err) {
    logServerError("auth/reset-password", err);
    return apiError(500, "Could not update the password. Try again.");
  }
}
