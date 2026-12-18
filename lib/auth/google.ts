/**
 * Google sign-in helpers shared by the auth pages.
 *
 * Google Identity Services puts the SHA-256 hex digest of the nonce into the
 * ID token. Supabase hashes the raw nonce the same way before comparing, so
 * `hashedNonce` goes to GIS and `nonce` goes to `signInWithIdToken`.
 */

export type GoogleAuthMode = "signin" | "signup";

export const GOOGLE_GIS_SCRIPT_SRC = "https://accounts.google.com/gsi/client";
export const GOOGLE_GIS_CONNECT_SRC = "https://accounts.google.com/gsi/";
export const GOOGLE_GIS_FRAME_SRC = "https://accounts.google.com/gsi/";
export const GOOGLE_GIS_STYLE_SRC = "https://accounts.google.com/gsi/style";

/** Legacy One Tap is a 391px card. Below this width it covers the auth form. */
export const GOOGLE_ONE_TAP_MIN_WIDTH = 1280;

const DEFAULT_NEXT_PATH = "/dashboard";
const AUTH_ERROR_FALLBACK = "Google sign-in failed. Try again.";

export function googleIdentityClientId(
  value: string | null | undefined = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID
): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function safeNextPath(next: string | null | undefined): string {
  if (typeof next !== "string") return DEFAULT_NEXT_PATH;
  const path = next.trim();
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return DEFAULT_NEXT_PATH;
  }
  if (
    !path.startsWith("/") ||
    path.startsWith("//") ||
    !decoded.startsWith("/") ||
    decoded.startsWith("//") ||
    path.includes("\\") ||
    decoded.includes("\\") ||
    path.includes("://") ||
    decoded.includes("://") ||
    /[\u0000-\u001F\u007F]/.test(decoded)
  ) {
    return DEFAULT_NEXT_PATH;
  }
  return path;
}

export function googleOAuthRedirectTo(origin: string, nextPath: string): string {
  const base = origin.replace(/\/+$/, "");
  return `${base}/auth/callback?next=${encodeURIComponent(safeNextPath(nextPath))}`;
}

export function googleButtonLabel(mode: GoogleAuthMode): string {
  switch (mode) {
    case "signin":
      return "Sign in with Google";
    case "signup":
      return "Sign up with Google";
    default: {
      const unreachable: never = mode;
      throw new Error(`Unknown Google auth mode: ${String(unreachable)}`);
    }
  }
}

export function googleButtonText(
  mode: GoogleAuthMode
): "signin_with" | "signup_with" {
  switch (mode) {
    case "signin":
      return "signin_with";
    case "signup":
      return "signup_with";
    default: {
      const unreachable: never = mode;
      throw new Error(`Unknown Google auth mode: ${String(unreachable)}`);
    }
  }
}

export function googlePendingLabel(mode: GoogleAuthMode): string {
  switch (mode) {
    case "signin":
      return "Signing in with Google…";
    case "signup":
      return "Signing up with Google…";
    default: {
      const unreachable: never = mode;
      throw new Error(`Unknown Google auth mode: ${String(unreachable)}`);
    }
  }
}

export function shouldPromptGoogleOneTap(viewportWidth: number): boolean {
  return (
    Number.isFinite(viewportWidth) && viewportWidth >= GOOGLE_ONE_TAP_MIN_WIDTH
  );
}

export function publicAuthError(message: string | null | undefined): string {
  const text = message?.trim() ?? "";
  if (!text || text.length > 180 || /[\r\n]/.test(text) || text.includes("eyJ")) {
    return AUTH_ERROR_FALLBACK;
  }
  return text;
}

export function googleFailureMessage(err: unknown): string {
  if (err instanceof Error && err.message === "Supabase is not configured") {
    return "Platform setup is incomplete. Contact the administrator.";
  }
  return AUTH_ERROR_FALLBACK;
}

function binaryString(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return binary;
}

export async function createGoogleNonce(
  randomBytes?: Uint8Array
): Promise<{ nonce: string; hashedNonce: string }> {
  const bytes = randomBytes ?? crypto.getRandomValues(new Uint8Array(32));
  const nonce = btoa(binaryString(bytes));
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(nonce)
  );
  const hashedNonce = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return { nonce, hashedNonce };
}
