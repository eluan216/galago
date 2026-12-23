import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import nextConfig from "../next.config";
import {
  GOOGLE_GIS_CONNECT_SRC,
  GOOGLE_GIS_FRAME_SRC,
  GOOGLE_GIS_SCRIPT_SRC,
  GOOGLE_GIS_STYLE_SRC,
  GOOGLE_ONE_TAP_MIN_WIDTH,
  createGoogleNonce,
  googleButtonLabel,
  googleButtonText,
  googleFailureMessage,
  googleIdentityClientId,
  googleOAuthRedirectTo,
  googlePendingLabel,
  publicAuthError,
  safeNextPath,
  shouldPromptGoogleOneTap,
} from "../lib/auth/google";
import {
  CROSS_ORIGIN_OPENER_POLICY,
  TELEGRAM_FRAME_ANCESTORS,
  contentSecurityPolicy,
  securityHeaders,
} from "../lib/security/headers";

test("nonce hash is the SHA-256 hex of the raw nonce, not of the random bytes", async () => {
  const bytes = Uint8Array.from([0, 1, 2, 255, 16, 32]);
  const { nonce, hashedNonce } = await createGoogleNonce(bytes);

  assert.equal(nonce, "AAEC/xAg");
  assert.equal(hashedNonce, createHash("sha256").update(nonce).digest("hex"));
  assert.equal(hashedNonce, hashedNonce.toLowerCase());
  assert.match(hashedNonce, /^[0-9a-f]{64}$/);
  assert.notEqual(hashedNonce, createHash("sha256").update(bytes).digest("hex"));
});

test("each nonce is unique and a second call does not reuse the first", async () => {
  const first = await createGoogleNonce();
  const second = await createGoogleNonce();
  assert.notEqual(first.nonce, second.nonce);
  assert.notEqual(first.hashedNonce, second.hashedNonce);
  assert.equal(first.nonce.length > 0, true);
});

test("Google Identity Services is used only when the client id is set", () => {
  const previous = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  delete process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  try {
    assert.equal(googleIdentityClientId(), null);
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    else process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = previous;
  }
  assert.equal(googleIdentityClientId(null), null);
  assert.equal(googleIdentityClientId("  "), null);
  assert.equal(googleIdentityClientId(""), null);
  assert.equal(
    googleIdentityClientId(" 123.apps.googleusercontent.com "),
    "123.apps.googleusercontent.com"
  );
});

test("post-login next paths stay on this site", () => {
  assert.equal(safeNextPath(null), "/dashboard");
  assert.equal(safeNextPath(undefined), "/dashboard");
  assert.equal(safeNextPath(""), "/dashboard");
  assert.equal(safeNextPath("https://evil.example"), "/dashboard");
  assert.equal(safeNextPath("//evil.example"), "/dashboard");
  assert.equal(safeNextPath("/%2F%2Fevil.example"), "/dashboard");
  assert.equal(safeNextPath("/\\evil.example"), "/dashboard");
  assert.equal(safeNextPath("/dashboard/wallet"), "/dashboard/wallet");
  assert.equal(safeNextPath(" /dashboard/orders "), "/dashboard/orders");
  assert.equal(safeNextPath("/dashboard?tab=1"), "/dashboard?tab=1");
});

test("OAuth fallback returns to this origin and a safe next path", () => {
  assert.equal(
    googleOAuthRedirectTo("https://galagong.com/", "/dashboard/wallet"),
    "https://galagong.com/auth/callback?next=%2Fdashboard%2Fwallet"
  );
  assert.equal(
    googleOAuthRedirectTo("https://galagong.com", "https://evil.example"),
    "https://galagong.com/auth/callback?next=%2Fdashboard"
  );
  assert.equal(
    googleOAuthRedirectTo("http://localhost:3000", "//evil.example/phish"),
    "http://localhost:3000/auth/callback?next=%2Fdashboard"
  );
});

test("button copy follows sign-in and sign-up", () => {
  assert.equal(googleButtonLabel("signin"), "Sign in with Google");
  assert.equal(googleButtonLabel("signup"), "Sign up with Google");
  assert.equal(googleButtonText("signin"), "signin_with");
  assert.equal(googleButtonText("signup"), "signup_with");
  assert.equal(googlePendingLabel("signin"), "Signing in with Google…");
  assert.equal(googlePendingLabel("signup"), "Signing up with Google…");
});

test("One Tap is skipped when it would cover the form", () => {
  assert.equal(shouldPromptGoogleOneTap(390), false);
  assert.equal(shouldPromptGoogleOneTap(GOOGLE_ONE_TAP_MIN_WIDTH - 1), false);
  assert.equal(shouldPromptGoogleOneTap(GOOGLE_ONE_TAP_MIN_WIDTH), true);
  assert.equal(shouldPromptGoogleOneTap(Number.NaN), false);
});

test("auth errors shown to the user stay short and drop tokens", () => {
  assert.equal(
    publicAuthError("Nonce mismatch"),
    "Google sign-in failed. Try again."
  );
  assert.equal(
    publicAuthError("Invalid login credentials"),
    "Email or password is incorrect."
  );
  assert.equal(publicAuthError("  "), "Google sign-in failed. Try again.");
  assert.equal(publicAuthError(null), "Google sign-in failed. Try again.");
  assert.equal(
    publicAuthError(`line\n${"x".repeat(20)}`),
    "Google sign-in failed. Try again."
  );
  assert.equal(
    publicAuthError("a".repeat(181)),
    "Google sign-in failed. Try again."
  );
  assert.equal(
    publicAuthError("bad eyJhbGciOiJub25lIn0.payload"),
    "Google sign-in failed. Try again."
  );
  assert.equal(
    googleFailureMessage(new Error("Supabase is not configured")),
    "Platform setup is incomplete. Contact the administrator."
  );
  assert.equal(
    googleFailureMessage(new Error("network")),
    "Google sign-in failed. Try again."
  );
});

function directive(policy: string, name: string): string {
  const found = policy
    .split("; ")
    .find((part) => part === name || part.startsWith(`${name} `));
  assert.ok(found, `missing CSP directive ${name}`);
  return found.slice(name.length).trim();
}

test("CSP allows Google Identity Services and still limits framing to Telegram", () => {
  const policy = contentSecurityPolicy();

  assert.equal(directive(policy, "default-src"), "'self'");
  assert.equal(directive(policy, "form-action"), "'self'");
  assert.equal(directive(policy, "frame-ancestors"), TELEGRAM_FRAME_ANCESTORS);
  assert.equal(
    directive(policy, "frame-ancestors").includes("accounts.google.com"),
    false
  );

  for (const source of [GOOGLE_GIS_SCRIPT_SRC, GOOGLE_GIS_CONNECT_SRC]) {
    assert.equal(directive(policy, "script-src").includes(source), true);
  }
  assert.equal(
    directive(policy, "connect-src").includes(GOOGLE_GIS_CONNECT_SRC),
    true
  );
  assert.equal(directive(policy, "frame-src").includes(GOOGLE_GIS_FRAME_SRC), true);
  assert.equal(directive(policy, "child-src").includes(GOOGLE_GIS_FRAME_SRC), true);
  assert.equal(directive(policy, "style-src").includes(GOOGLE_GIS_STYLE_SRC), true);

  assert.equal(directive(policy, "script-src").includes("challenges.cloudflare.com"), true);
  assert.equal(directive(policy, "connect-src").includes("https://*.supabase.co"), true);
  assert.equal(directive(policy, "connect-src").includes("wss://*.supabase.co"), true);
  assert.equal(
    securityHeaders.find((header) => header.key === "Content-Security-Policy")?.value,
    policy
  );
  assert.equal(
    securityHeaders.find((header) => header.key === "Cross-Origin-Opener-Policy")
      ?.value,
    CROSS_ORIGIN_OPENER_POLICY
  );
  assert.equal(
    securityHeaders.some((header) => header.key === "X-Frame-Options"),
    false
  );
});

test("published headers match the GIS and Telegram policy", async () => {
  assert.equal(typeof nextConfig.headers, "function");
  if (typeof nextConfig.headers !== "function") return;
  const rules = await nextConfig.headers();
  const site = rules.find((rule) => rule.source === "/(.*)");
  assert.ok(site);
  const csp = site.headers.find((header) => header.key === "Content-Security-Policy");
  const coop = site.headers.find(
    (header) => header.key === "Cross-Origin-Opener-Policy"
  );
  assert.equal(csp?.value, contentSecurityPolicy());
  assert.equal(coop?.value, CROSS_ORIGIN_OPENER_POLICY);
  assert.equal(
    site.headers.some((header) => header.key === "X-Frame-Options"),
    false
  );
});

test("auth pages share GoogleSignIn and do not call Supabase OAuth directly", () => {
  const signin = readFileSync("app/auth/signin/page.tsx", "utf8");
  const signup = readFileSync("app/auth/signup/page.tsx", "utf8");
  for (const source of [signin, signup]) {
    assert.match(source, /GoogleSignIn/);
    assert.doesNotMatch(source, /signInWithOAuth/);
    assert.doesNotMatch(source, /signInWithIdToken/);
  }
  assert.match(signin, /mode="signin"/);
  assert.match(signup, /mode="signup"/);
  assert.match(signup, /Sign up with Google|mode="signup"/);
  const button = readFileSync("components/GoogleSignIn.tsx", "utf8");
  assert.match(button, /signInWithIdToken/);
  assert.match(button, /signInWithOAuth/);
  assert.match(button, /googleIdentityClientId/);
  assert.match(button, /createGoogleNonce/);
});
