/**
 * Email auth helpers for confirmation, recovery, magic links, invites, and
 * password updates. Callback routing stays on this site and only accepts
 * known Supabase email OTP types.
 */

import { safeNextPath } from "@/lib/auth/google";
import {
  MIN_PASSWORD_LENGTH,
  passwordsMatch,
  validateStrongPassword,
} from "@/lib/auth/password";

export const EMAIL_AUTH_TYPES = [
  "signup",
  "recovery",
  "magiclink",
  "invite",
  "email_change",
  "email",
] as const;

export type EmailAuthType = (typeof EMAIL_AUTH_TYPES)[number];

export const RESET_PASSWORD_PATH = "/auth/reset-password";
export const SET_PASSWORD_PATH = "/auth/set-password";
export const FORGOT_PASSWORD_PATH = "/auth/forgot-password";
export const RESEND_CONFIRMATION_PATH = "/auth/resend-confirmation";
export const MAGIC_LINK_PATH = "/auth/magic-link";
export const DEFAULT_AUTH_NEXT_PATH = "/dashboard";
export { MIN_PASSWORD_LENGTH };

export const FORGOT_PASSWORD_SENT =
  "If an account exists for that email, we sent a reset link.";
export const RESEND_CONFIRMATION_SENT =
  "If that email still needs confirmation, we sent a new link.";
export const MAGIC_LINK_SENT =
  "If an account exists for that email, we sent a sign-in link.";

export type AuthCallbackClient = {
  auth: {
    exchangeCodeForSession: (
      code: string
    ) => Promise<{ error: { message?: string } | null }>;
    verifyOtp: (params: {
      token_hash: string;
      type: EmailAuthType;
    }) => Promise<{ error: { message?: string } | null }>;
  };
};

export type AuthCallbackInput = {
  error: string | null;
  errorDescription: string | null;
  code: string | null;
  tokenHash: string | null;
  type: string | null;
  next: string | null;
};

export function parseEmailAuthType(
  value: string | null | undefined
): EmailAuthType | null {
  if (typeof value !== "string") return null;
  const type = value.trim();
  return (EMAIL_AUTH_TYPES as readonly string[]).includes(type)
    ? (type as EmailAuthType)
    : null;
}

export function defaultNextPathForEmailType(type: EmailAuthType): string {
  switch (type) {
    case "recovery":
    case "invite":
      return RESET_PASSWORD_PATH;
    case "signup":
    case "magiclink":
    case "email_change":
    case "email":
      return DEFAULT_AUTH_NEXT_PATH;
    default: {
      const unreachable: never = type;
      throw new Error(`Unknown email auth type: ${String(unreachable)}`);
    }
  }
}

export function readAuthCallbackInput(
  searchParams: URLSearchParams
): AuthCallbackInput {
  return {
    error: searchParams.get("error"),
    errorDescription: searchParams.get("error_description"),
    code: searchParams.get("code"),
    tokenHash: searchParams.get("token_hash"),
    type: searchParams.get("type"),
    next: searchParams.get("next"),
  };
}

export function authCallbackHasProviderError(input: AuthCallbackInput): boolean {
  return Boolean(input.error || input.errorDescription);
}

function explicitSafeNextPath(next: string | null): string | null {
  if (typeof next !== "string") return null;
  const candidate = next.trim();
  if (!candidate) return null;
  const safe = safeNextPath(candidate);
  return safe === candidate ? safe : null;
}

/**
 * Where to send the user after a successful callback.
 * An explicit safe `next` wins. Recovery and invite otherwise open the
 * reset-password page so the signed-in user can choose a password.
 */
export function authCallbackNextPath(
  input: Pick<AuthCallbackInput, "type" | "next">
): string {
  const explicit = explicitSafeNextPath(input.next);
  if (explicit) return explicit;
  const type = parseEmailAuthType(input.type);
  if (type) return defaultNextPathForEmailType(type);
  return DEFAULT_AUTH_NEXT_PATH;
}

/** Where to send the user when a callback cannot finish the session. */
export function authCallbackFailurePath(
  input: Pick<AuthCallbackInput, "type">
): string {
  const type = parseEmailAuthType(input.type);
  if (!type) return "/auth/signin?error=auth";
  switch (type) {
    case "recovery":
      return `${FORGOT_PASSWORD_PATH}?error=expired`;
    case "invite":
      return "/auth/signin?error=invite";
    case "signup":
      return `${RESEND_CONFIRMATION_PATH}?error=expired`;
    case "magiclink":
      return `${MAGIC_LINK_PATH}?error=expired`;
    case "email_change":
    case "email":
      return "/auth/signin?error=auth";
    default: {
      const unreachable: never = type;
      throw new Error(`Unknown email auth type: ${String(unreachable)}`);
    }
  }
}

export async function completeAuthCallback(
  supabase: AuthCallbackClient,
  input: AuthCallbackInput
): Promise<boolean> {
  if (authCallbackHasProviderError(input)) return false;

  if (input.code) {
    const { error } = await supabase.auth.exchangeCodeForSession(input.code);
    return !error;
  }

  const type = parseEmailAuthType(input.type);
  if (input.tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: input.tokenHash,
      type,
    });
    return !error;
  }

  return false;
}

export function passwordResetRedirectTo(origin: string): string {
  const base = origin.replace(/\/+$/, "");
  return `${base}/auth/callback?next=${encodeURIComponent(RESET_PASSWORD_PATH)}`;
}

export function signupConfirmationRedirectTo(origin: string): string {
  const base = origin.replace(/\/+$/, "");
  return `${base}/auth/callback`;
}

export function magicLinkRedirectTo(origin: string, nextPath?: string): string {
  const base = origin.replace(/\/+$/, "");
  const next = nextPath ? safeNextPath(nextPath) : DEFAULT_AUTH_NEXT_PATH;
  return `${base}/auth/callback?next=${encodeURIComponent(next)}`;
}

export function normalizeAuthEmail(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase().slice(0, 320) : "";
}

export function validateNewPassword(
  password: unknown,
  confirmPassword: unknown
): { ok: true; password: string } | { ok: false; error: string } {
  if (typeof password !== "string" || typeof confirmPassword !== "string") {
    return { ok: false, error: "Enter and confirm your new password." };
  }
  if (!password || !confirmPassword) {
    return { ok: false, error: "Enter and confirm your new password." };
  }
  const strong = validateStrongPassword(password);
  if (!strong.ok) return strong;
  if (!passwordsMatch(password, confirmPassword)) {
    return { ok: false, error: "Passwords do not match." };
  }
  return { ok: true, password: strong.password };
}

/** Documented token_hash callback URL for a Supabase email template. */
export function emailTokenHashCallbackUrl(
  origin: string,
  type: EmailAuthType,
  nextPath?: string
): string {
  const base = origin.replace(/\/+$/, "");
  const next = nextPath ? `&next=${nextPath}` : "";
  return `${base}/auth/callback?token_hash={{ .TokenHash }}&type=${type}${next}`;
}
