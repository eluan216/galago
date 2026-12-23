import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  CRYPTO_START_FAILED,
  FIAT_START_FAILED,
  isMissingServiceRoleError,
  walletCallbackErrorMessage,
} from "../lib/funding/errors";

test("wallet callback query codes map to actionable messages", () => {
  assert.match(walletCallbackErrorMessage("missing_ref") || "", /reference/);
  assert.match(walletCallbackErrorMessage("payment_failed") || "", /No wallet credit/);
  assert.match(walletCallbackErrorMessage("credit_failed") || "", /not credited/);
  assert.match(walletCallbackErrorMessage("amount_mismatch") || "", /did not match/);
  assert.equal(walletCallbackErrorMessage(null), null);
  assert.match(
    walletCallbackErrorMessage("unknown_code") || "",
    /contact support/
  );
});

test("missing service role is detected without exposing the secret name to users", () => {
  assert.equal(
    isMissingServiceRoleError(
      new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY")
    ),
    true
  );
  assert.equal(isMissingServiceRoleError(new Error("network")), false);
  assert.equal(FIAT_START_FAILED.includes("SUPABASE"), false);
  assert.equal(CRYPTO_START_FAILED.includes("NOWPayments_API"), false);
});

test("funding routes return specific safe errors instead of generic 500 text", () => {
  const fiat = readFileSync("app/api/fiat/initialize/route.ts", "utf8");
  const crypto = readFileSync("app/api/crypto/create-invoice/route.ts", "utf8");
  const wallet = readFileSync("app/dashboard/wallet/page.tsx", "utf8");

  assert.match(fiat, /FIAT_START_FAILED/);
  assert.match(fiat, /FIAT_RECORD_FAILED/);
  assert.match(fiat, /FIAT_SETUP_INCOMPLETE/);
  assert.doesNotMatch(fiat, /Failed to initialize payment/);
  assert.match(crypto, /CRYPTO_START_FAILED/);
  assert.match(crypto, /CRYPTO_RECORD_FAILED/);
  assert.doesNotMatch(crypto, /Internal server error/);
  assert.doesNotMatch(crypto, /Failed to create deposit record/);
  assert.match(wallet, /walletCallbackErrorMessage/);
  assert.match(wallet, /Sign in again to fund your wallet/);
});
