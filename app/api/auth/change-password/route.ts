import { NextResponse, type NextRequest } from "next/server";
import { friendlyAuthError } from "@/lib/auth/errors";
import { validateNewPassword } from "@/lib/auth/email";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimitDurable } from "@/lib/security/rate-limit";
import { createRouteClient } from "@/lib/supabase/route";

/**
 * Change the signed-in user's password. The current password is verified
 * first so a stolen session cannot set a new password by itself.
 */
export async function POST(req: NextRequest) {
  let body: {
    currentPassword?: unknown;
    password?: unknown;
    confirmPassword?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return apiError(400, "Invalid request");
  }

  const currentPassword =
    typeof body.currentPassword === "string" ? body.currentPassword : "";
  if (!currentPassword) {
    return apiError(400, "Enter your current password.");
  }

  const checked = validateNewPassword(body.password, body.confirmPassword);
  if (!checked.ok) return apiError(400, checked.error);
  if (checked.password === currentPassword) {
    return apiError(400, "Choose a new password that is different from the current one.");
  }

  try {
    const res = NextResponse.json({ ok: true });
    const supabase = createRouteClient(req, res);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user?.email) return apiError(401, "Sign in to change your password.");

    const ipLimit = await rateLimitDurable(
      `auth-change-ip:${clientKey(req, user.id)}`,
      8,
      10 * 60_000
    );
    if (!ipLimit.ok) {
      return apiError(429, "Too many attempts. Wait a few minutes and try again.", {
        retryAfterSec: ipLimit.retryAfterSec,
      });
    }

    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });
    if (verifyError) {
      const weak =
        verifyError.name === "AuthWeakPasswordError" ||
        /weak.?password/i.test(verifyError.message);
      if (!weak) return apiError(400, "Current password is incorrect.");
    }

    const { error } = await supabase.auth.updateUser({
      password: checked.password,
    });
    if (error) {
      logServerError("auth/change-password", error);
      return apiError(
        400,
        friendlyAuthError(error, "Could not update the password. Try again.")
          .message
      );
    }
    return res;
  } catch (err) {
    logServerError("auth/change-password", err);
    return apiError(500, "Could not update the password. Try again.");
  }
}
