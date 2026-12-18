import assert from "node:assert/strict";
import test from "node:test";
import { validateNewPassword } from "../lib/auth/email";
import {
  checkPassword,
  MIN_PASSWORD_LENGTH,
  validateStrongPassword,
} from "../lib/auth/password";

test("strong passwords need length, case, number, and symbol", () => {
  assert.equal(MIN_PASSWORD_LENGTH, 10);
  assert.equal(validateStrongPassword("Galago#2026").ok, true);
  assert.equal(validateStrongPassword("short1!A").ok, false);
  assert.equal(validateStrongPassword("galago#2026").ok, false);
  assert.equal(validateStrongPassword("GALAGO#2026").ok, false);
  assert.equal(validateStrongPassword("GalagoPass").ok, false);
  assert.equal(validateStrongPassword("Galago2026").ok, false);
});

test("leading or trailing spaces and trivial passwords are rejected", () => {
  assert.equal(validateStrongPassword(" Galago#2026").ok, false);
  assert.equal(validateStrongPassword("Galago#2026 ").ok, false);
  assert.equal(validateStrongPassword("Password123!").ok, false);
  assert.equal(checkPassword("").ok, false);
});

test("password checklist reports each rule independently", () => {
  const rules = Object.fromEntries(
    checkPassword("Galago#2026").rules.map((rule) => [rule.id, rule.ok])
  );
  assert.equal(rules.length, true);
  assert.equal(rules.uppercase, true);
  assert.equal(rules.lowercase, true);
  assert.equal(rules.number, true);
  assert.equal(rules.symbol, true);
  assert.equal(rules.whitespace, true);
  assert.equal(rules.trivial, true);
});

test("reset helper uses the shared strong password policy", () => {
  assert.equal(validateNewPassword("Galago#2026", "Galago#2026").ok, true);
  assert.equal(validateNewPassword("abcdef", "abcdef").ok, false);
});
