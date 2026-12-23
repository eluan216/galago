/**
 * Map Supabase Auth errors to short, user-safe copy.
 * Raw provider messages stay on the server logs.
 */

export type AuthErrorLike = {
  message?: string | null;
  code?: string | null;
  name?: string | null;
  status?: number | null;
};

export type FriendlyAuthError = {
  message: string;
  code: string | null;
};

export const AUTH_ERROR_FALLBACK = "Something went wrong. Try again.";
export const EMAIL_UNCONFIRMED_CODE = "email_unconfirmed";

function errorText(error: AuthErrorLike | string | null | undefined): string {
  if (typeof error === "string") return error.trim();
  return error?.message?.trim() ?? "";
}

function errorCode(error: AuthErrorLike | string | null | undefined): string {
  if (!error || typeof error === "string") return "";
  return (error.code || "").trim().toLowerCase();
}

function errorName(error: AuthErrorLike | string | null | undefined): string {
  if (!error || typeof error === "string") return "";
  return (error.name || "").trim();
}

function looksUnsafe(text: string): boolean {
  return (
    text.length > 180 ||
    /[\r\n]/.test(text) ||
    text.includes("eyJ") ||
    /https?:\/\//i.test(text)
  );
}

/**
 * Convert a Supabase Auth error into copy that is safe to show in the UI.
 * Unknown or unsafe messages collapse to `fallback`.
 */
export function friendlyAuthError(
  error: AuthErrorLike | string | null | undefined,
  fallback = AUTH_ERROR_FALLBACK
): FriendlyAuthError {
  const text = errorText(error);
  const code = errorCode(error);
  const name = errorName(error);
  const lower = text.toLowerCase();

  if (
    code === "email_not_confirmed" ||
    /email not confirmed/.test(lower) ||
    /email_not_confirmed/.test(lower)
  ) {
    return {
      message:
        "Confirm your email before signing in. You can request a new confirmation link.",
      code: EMAIL_UNCONFIRMED_CODE,
    };
  }

  if (
    code === "invalid_credentials" ||
    /invalid login credentials/.test(lower) ||
    /invalid credentials/.test(lower)
  ) {
    return {
      message: "Email or password is incorrect.",
      code: "invalid_credentials",
    };
  }

  if (
    code === "user_already_exists" ||
    /user already registered/.test(lower) ||
    /already been registered/.test(lower)
  ) {
    return {
      message: "An account with this email already exists. Sign in instead.",
      code: "user_already_exists",
    };
  }

  if (
    name === "AuthWeakPasswordError" ||
    code === "weak_password" ||
    /weak.?password/.test(lower) ||
    /password should be/.test(lower) ||
    /password is known to be weak/.test(lower)
  ) {
    return {
      message:
        "Choose a stronger password with at least 10 characters, including upper and lower case letters, a number, and a symbol.",
      code: "weak_password",
    };
  }

  if (
    /new password should be different/.test(lower) ||
    /same as the old password/.test(lower)
  ) {
    return {
      message: "Choose a new password that is different from the current one.",
      code: "same_password",
    };
  }

  if (
    code === "otp_expired" ||
    /token has expired/.test(lower) ||
    /otp_expired/.test(lower) ||
    /email link is invalid or has expired/.test(lower) ||
    /invalid or expired/.test(lower)
  ) {
    return {
      message: "This link is invalid or has expired. Request a new one.",
      code: "otp_expired",
    };
  }

  if (
    code === "over_email_send_rate_limit" ||
    code === "over_request_rate_limit" ||
    /rate limit/.test(lower) ||
    /only request this after/.test(lower) ||
    /email rate limit exceeded/.test(lower)
  ) {
    return {
      message: "Too many emails were requested. Wait a minute and try again.",
      code: "rate_limited",
    };
  }

  if (
    /unable to validate email/.test(lower) ||
    /invalid email/.test(lower) ||
    code === "validation_failed"
  ) {
    return {
      message: "Enter a valid email address.",
      code: "invalid_email",
    };
  }

  if (/signups not allowed/.test(lower) || code === "signup_disabled") {
    return {
      message: "New accounts cannot be created right now. Try again later.",
      code: "signup_disabled",
    };
  }

  if (
    /user not found/.test(lower) ||
    code === "user_not_found" ||
    /signups not allowed for otp/.test(lower)
  ) {
    return {
      message: "If an account exists for that email, we sent a message.",
      code: "user_not_found",
    };
  }

  if (
    /auth session missing/.test(lower) ||
    /session missing/.test(lower) ||
    code === "session_not_found"
  ) {
    return {
      message: "Your session expired. Sign in again.",
      code: "session_missing",
    };
  }

  if (/captcha/.test(lower) || code === "captcha_failed") {
    return {
      message: "Complete the bot check.",
      code: "captcha_failed",
    };
  }

  if (!text || looksUnsafe(text)) {
    return { message: fallback, code: code || null };
  }

  return { message: fallback, code: code || null };
}

export function friendlyAuthErrorMessage(
  error: AuthErrorLike | string | null | undefined,
  fallback = AUTH_ERROR_FALLBACK
): string {
  return friendlyAuthError(error, fallback).message;
}
