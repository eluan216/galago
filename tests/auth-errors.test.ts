import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  EMAIL_UNCONFIRMED_CODE,
  friendlyAuthError,
  friendlyAuthErrorMessage,
} from "../lib/auth/errors";

test("maps common Supabase auth errors to user-safe copy", () => {
  assert.deepEqual(friendlyAuthError("Invalid login credentials"), {
    message: "Email or password is incorrect.",
    code: "invalid_credentials",
  });
  assert.equal(
    friendlyAuthError({ message: "Email not confirmed", code: "email_not_confirmed" })
      .code,
    EMAIL_UNCONFIRMED_CODE
  );
  assert.match(
    friendlyAuthErrorMessage("User already registered"),
    /already exists/
  );
  assert.match(
    friendlyAuthErrorMessage({
      name: "AuthWeakPasswordError",
      message: "Password is known to be weak",
    }),
    /stronger password/
  );
  assert.match(
    friendlyAuthErrorMessage("Token has expired or is invalid"),
    /expired/
  );
  assert.match(
    friendlyAuthErrorMessage("Email rate limit exceeded"),
    /Too many emails/
  );
  assert.equal(
    friendlyAuthErrorMessage("Unable to validate email address: invalid format"),
    "Enter a valid email address."
  );
});

test("does not leak raw or unsafe provider messages", () => {
  assert.equal(
    friendlyAuthErrorMessage("AuthApiError: unexpected internal detail"),
    "Something went wrong. Try again."
  );
  assert.equal(
    friendlyAuthErrorMessage("bad eyJhbGciOiJub25lIn0.payload"),
    "Something went wrong. Try again."
  );
  assert.equal(
    friendlyAuthErrorMessage("see https://example.supabase.co/auth/v1"),
    "Something went wrong. Try again."
  );
  assert.equal(
    friendlyAuthErrorMessage("line\nbreak"),
    "Something went wrong. Try again."
  );
});

test("auth API routes return mapped errors instead of raw Supabase text", () => {
  const signin = readFileSync("app/api/auth/signin/route.ts", "utf8");
  const signup = readFileSync("app/api/auth/signup/route.ts", "utf8");
  const reset = readFileSync("app/api/auth/reset-password/route.ts", "utf8");
  const change = readFileSync("app/api/auth/change-password/route.ts", "utf8");

  for (const source of [signin, signup, reset, change]) {
    assert.match(source, /friendlyAuthError/);
    assert.doesNotMatch(source, /apiError\(400, error\.message\)/);
  }
});
