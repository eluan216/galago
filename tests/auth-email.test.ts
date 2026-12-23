import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  EMAIL_AUTH_TYPES,
  FORGOT_PASSWORD_SENT,
  RESET_PASSWORD_PATH,
  authCallbackFailurePath,
  authCallbackHasProviderError,
  authCallbackNextPath,
  completeAuthCallback,
  defaultNextPathForEmailType,
  emailTokenHashCallbackUrl,
  normalizeAuthEmail,
  parseEmailAuthType,
  passwordResetRedirectTo,
  readAuthCallbackInput,
  validateNewPassword,
  type AuthCallbackClient,
  type EmailAuthType,
} from "../lib/auth/email";
import { publicAppUrl, requestOrigin } from "../lib/auth/origin";

function fakeClient(options?: {
  exchangeError?: boolean;
  verifyError?: boolean;
}): AuthCallbackClient & {
  exchanged: string[];
  verified: { token_hash: string; type: EmailAuthType }[];
} {
  const exchanged: string[] = [];
  const verified: { token_hash: string; type: EmailAuthType }[] = [];
  return {
    exchanged,
    verified,
    auth: {
      async exchangeCodeForSession(code: string) {
        exchanged.push(code);
        return { error: options?.exchangeError ? { message: "bad code" } : null };
      },
      async verifyOtp(params: { token_hash: string; type: EmailAuthType }) {
        verified.push(params);
        return {
          error: options?.verifyError ? { message: "bad token" } : null,
        };
      },
    },
  };
}

test("every Supabase email auth type is accepted", () => {
  assert.deepEqual([...EMAIL_AUTH_TYPES], [
    "signup",
    "recovery",
    "magiclink",
    "invite",
    "email_change",
    "email",
  ]);
  for (const type of EMAIL_AUTH_TYPES) {
    assert.equal(parseEmailAuthType(type), type);
    assert.equal(parseEmailAuthType(` ${type} `), type);
  }
  assert.equal(parseEmailAuthType("sms"), null);
  assert.equal(parseEmailAuthType("phone_change"), null);
  assert.equal(parseEmailAuthType(""), null);
  assert.equal(parseEmailAuthType(null), null);
});

test("callback next path honors a safe next and type defaults", () => {
  assert.equal(
    authCallbackNextPath({ type: "recovery", next: null }),
    RESET_PASSWORD_PATH
  );
  assert.equal(
    authCallbackNextPath({ type: "invite", next: null }),
    RESET_PASSWORD_PATH
  );
  assert.equal(
    authCallbackNextPath({ type: "recovery", next: "/auth/reset-password" }),
    "/auth/reset-password"
  );
  assert.equal(
    authCallbackNextPath({ type: "signup", next: null }),
    "/dashboard"
  );
  assert.equal(
    authCallbackNextPath({ type: "magiclink", next: "/dashboard/wallet" }),
    "/dashboard/wallet"
  );
  assert.equal(
    authCallbackNextPath({ type: "email_change", next: "https://evil.example" }),
    "/dashboard"
  );
  assert.equal(
    authCallbackNextPath({ type: "recovery", next: "//evil.example" }),
    RESET_PASSWORD_PATH
  );
  assert.equal(
    authCallbackNextPath({ type: "invite", next: "https://evil.example" }),
    RESET_PASSWORD_PATH
  );
  assert.equal(defaultNextPathForEmailType("email"), "/dashboard");
  assert.equal(defaultNextPathForEmailType("invite"), RESET_PASSWORD_PATH);
});

test("callback verifies token_hash for every email auth type", async () => {
  for (const type of EMAIL_AUTH_TYPES) {
    const client = fakeClient();
    const input = readAuthCallbackInput(
      new URLSearchParams({ token_hash: `hash-${type}`, type })
    );
    assert.equal(await completeAuthCallback(client, input), true);
    assert.deepEqual(client.verified, [
      { token_hash: `hash-${type}`, type },
    ]);
    assert.deepEqual(client.exchanged, []);
  }
});

test("callback keeps PKCE code exchange and rejects unknown email types", async () => {
  const pkce = fakeClient();
  const pkceInput = readAuthCallbackInput(
    new URLSearchParams({ code: "pkce-code", next: "/dashboard/wallet" })
  );
  assert.equal(await completeAuthCallback(pkce, pkceInput), true);
  assert.deepEqual(pkce.exchanged, ["pkce-code"]);
  assert.deepEqual(pkce.verified, []);
  assert.equal(authCallbackNextPath(pkceInput), "/dashboard/wallet");

  const unknown = fakeClient();
  const unknownInput = readAuthCallbackInput(
    new URLSearchParams({ token_hash: "abc", type: "sms" })
  );
  assert.equal(await completeAuthCallback(unknown, unknownInput), false);
  assert.deepEqual(unknown.verified, []);

  const failed = fakeClient({ verifyError: true });
  const recovery = readAuthCallbackInput(
    new URLSearchParams({ token_hash: "abc", type: "recovery" })
  );
  assert.equal(await completeAuthCallback(failed, recovery), false);

  const providerError = readAuthCallbackInput(
    new URLSearchParams({ error: "access_denied", token_hash: "abc", type: "signup" })
  );
  assert.equal(authCallbackHasProviderError(providerError), true);
  const blocked = fakeClient();
  assert.equal(await completeAuthCallback(blocked, providerError), false);
  assert.deepEqual(blocked.verified, []);
});

test("password reset helpers validate input and build the callback redirect", () => {
  assert.equal(
    passwordResetRedirectTo("https://galagong.com/"),
    "https://galagong.com/auth/callback?next=%2Fauth%2Freset-password"
  );
  assert.equal(normalizeAuthEmail("  Person@Example.COM "), "person@example.com");
  assert.equal(normalizeAuthEmail(12), "");
  assert.deepEqual(validateNewPassword("Galago#2026", "Galago#2026"), {
    ok: true,
    password: "Galago#2026",
  });
  assert.equal(validateNewPassword("123", "123").ok, false);
  assert.equal(validateNewPassword("secret1", "secret1").ok, false);
  assert.equal(validateNewPassword("Galago#2026", "Galago#2027").ok, false);
  assert.equal(validateNewPassword("", "").ok, false);
  assert.match(FORGOT_PASSWORD_SENT, /If an account exists/);
});

test("email template token_hash URLs stay on the app callback", () => {
  assert.equal(
    emailTokenHashCallbackUrl("https://galagong.com", "signup"),
    "https://galagong.com/auth/callback?token_hash={{ .TokenHash }}&type=signup"
  );
  assert.equal(
    emailTokenHashCallbackUrl(
      "https://galagong.com",
      "recovery",
      "/auth/reset-password"
    ),
    "https://galagong.com/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/auth/reset-password"
  );
  assert.equal(
    emailTokenHashCallbackUrl("https://galagong.com", "magiclink"),
    "https://galagong.com/auth/callback?token_hash={{ .TokenHash }}&type=magiclink"
  );
  assert.equal(
    emailTokenHashCallbackUrl(
      "https://galagong.com",
      "invite",
      "/auth/reset-password"
    ),
    "https://galagong.com/auth/callback?token_hash={{ .TokenHash }}&type=invite&next=/auth/reset-password"
  );
  assert.equal(
    emailTokenHashCallbackUrl("https://galagong.com", "email_change"),
    "https://galagong.com/auth/callback?token_hash={{ .TokenHash }}&type=email_change"
  );
});

test("public app URL prefers NEXT_PUBLIC_APP_URL for reset emails", () => {
  const previous = process.env.NEXT_PUBLIC_APP_URL;
  process.env.NEXT_PUBLIC_APP_URL = "https://galagong.com/";
  try {
    const req = {
      headers: new Headers({ host: "preview.example" }),
      url: "https://preview.example/api/auth/forgot-password",
    };
    assert.equal(publicAppUrl(req), "https://galagong.com");
    assert.equal(requestOrigin(req), "https://preview.example");
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = previous;
  }
});

test("callback failure paths send recovery, invite, and signup to the right page", () => {
  assert.equal(
    authCallbackFailurePath({ type: "recovery" }),
    "/auth/forgot-password?error=expired"
  );
  assert.equal(
    authCallbackFailurePath({ type: "invite" }),
    "/auth/signin?error=invite"
  );
  assert.equal(
    authCallbackFailurePath({ type: "signup" }),
    "/auth/resend-confirmation?error=expired"
  );
  assert.equal(
    authCallbackFailurePath({ type: "magiclink" }),
    "/auth/magic-link?error=expired"
  );
  assert.equal(authCallbackFailurePath({ type: "email_change" }), "/auth/signin?error=auth");
  assert.equal(authCallbackFailurePath({ type: "sms" }), "/auth/signin?error=auth");
});

test("auth pages, routes, and middleware keep the recovery session on reset-password", () => {
  const signin = readFileSync("app/auth/signin/page.tsx", "utf8");
  const signup = readFileSync("app/auth/signup/page.tsx", "utf8");
  const forgot = readFileSync("app/auth/forgot-password/page.tsx", "utf8");
  const reset = readFileSync("app/auth/reset-password/page.tsx", "utf8");
  const resend = readFileSync("app/auth/resend-confirmation/page.tsx", "utf8");
  const magic = readFileSync("app/auth/magic-link/page.tsx", "utf8");
  const callback = readFileSync("app/auth/callback/route.ts", "utf8");
  const forgotApi = readFileSync("app/api/auth/forgot-password/route.ts", "utf8");
  const resetApi = readFileSync("app/api/auth/reset-password/route.ts", "utf8");
  const signupApi = readFileSync("app/api/auth/signup/route.ts", "utf8");
  const resendApi = readFileSync("app/api/auth/resend-confirmation/route.ts", "utf8");
  const magicApi = readFileSync("app/api/auth/magic-link/route.ts", "utf8");
  const middleware = readFileSync("middleware.ts", "utf8");
  const readme = readFileSync("README.md", "utf8");

  assert.match(signin, /Forgot password\?/);
  assert.match(signin, /\/auth\/forgot-password/);
  assert.match(signin, /\/auth\/magic-link/);
  assert.match(signin, /Resend confirmation email/);
  assert.doesNotMatch(signin, /\/api\/auth\/magic-link/);
  assert.doesNotMatch(signin, /Need a new confirmation email/);
  assert.doesNotMatch(signin, /Email link/);
  assert.match(signup, /acceptedTerms/);
  assert.match(signup, /\/legal#terms/);
  assert.match(signup, /Resend confirmation/);
  assert.match(signup, /\/auth\/resend-confirmation/);
  assert.match(forgot, /\/api\/auth\/forgot-password/);
  assert.match(forgot, /Turnstile/);
  assert.match(forgot, /\/auth\/magic-link/);
  assert.match(reset, /\/api\/auth\/reset-password/);
  assert.match(reset, /confirmPassword/);
  assert.match(reset, /PasswordChecklist/);
  assert.match(resend, /\/api\/auth\/resend-confirmation/);
  assert.match(magic, /\/api\/auth\/magic-link/);
  assert.match(magic, /Turnstile/);
  assert.match(callback, /completeAuthCallback/);
  assert.match(callback, /authCallbackFailurePath/);
  assert.match(forgotApi, /resetPasswordForEmail/);
  assert.match(forgotApi, /passwordResetRedirectTo/);
  assert.match(forgotApi, /guardAuthAttempt/);
  assert.match(resetApi, /updateUser/);
  assert.match(resetApi, /getUser/);
  assert.match(signupApi, /acceptedTerms/);
  assert.match(resendApi, /auth\.resend/);
  assert.match(resendApi, /type: "signup"/);
  assert.match(magicApi, /signInWithOtp/);
  assert.match(magicApi, /shouldCreateUser: false/);

  assert.match(middleware, /\/auth\/forgot-password/);
  assert.match(middleware, /\/auth\/resend-confirmation/);
  assert.match(middleware, /\/auth\/magic-link/);
  assert.doesNotMatch(middleware, /\/auth\/reset-password/);
  assert.match(
    middleware,
    /matcher: \[[\s\S]*\/auth\/forgot-password[\s\S]*\]/
  );

  for (const snippet of [
    "token_hash={{ .TokenHash }}&type=signup",
    "token_hash={{ .TokenHash }}&type=recovery&next=/auth/reset-password",
    "token_hash={{ .TokenHash }}&type=magiclink",
    "token_hash={{ .TokenHash }}&type=invite&next=/auth/reset-password",
    "token_hash={{ .TokenHash }}&type=email_change",
  ]) {
    assert.equal(readme.includes(snippet), true, snippet);
  }
});
