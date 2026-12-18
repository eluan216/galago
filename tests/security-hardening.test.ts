import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isCronAuthorized } from "../lib/security/cron";
import { vendorConfigurationStatus } from "../lib/ops/vendor-status";

test("credit_wallet migration keys idempotency on reference id", () => {
  const sql = readFileSync(
    "supabase/migrations/20261218233000_credit_wallet_idempotency_and_admin_audit.sql",
    "utf8"
  );
  assert.match(sql, /reference_id = v_reference_id/);
  assert.match(sql, /ledger_entries_deposit_credit_uidx/);
  assert.match(sql, /admin_audit_log/);
  assert.match(sql, /fa41432f-e7c1-4e61-8766-402efefae23d/);
  assert.doesNotMatch(sql, /description = p_description/);
});

test("fiat credit refuses unknown references instead of inserting from webhook metadata", () => {
  const source = readFileSync("lib/fiat/credit.ts", "utf8");
  assert.match(source, /deposit_not_found/);
  assert.doesNotMatch(source, /\.insert\(/);
});

test("catalog refresh GET requires cron or admin credentials", () => {
  const source = readFileSync("app/api/catalog/sync/route.ts", "utf8");
  assert.match(source, /isCronAuthorized/);
  assert.match(source, /requireAdminRequest/);
});

test("vendor status reports booleans only", () => {
  const previous = process.env.PAYSTACK_SECRET_KEY;
  process.env.PAYSTACK_SECRET_KEY = "sk_test_secret_value";
  try {
    const flags = vendorConfigurationStatus();
    const paystack = flags.find((flag) => flag.id === "paystack");
    assert.equal(paystack?.configured, true);
    assert.equal(JSON.stringify(flags).includes("sk_test_secret_value"), false);
  } finally {
    if (previous === undefined) delete process.env.PAYSTACK_SECRET_KEY;
    else process.env.PAYSTACK_SECRET_KEY = previous;
  }
});

test("spoofed Vercel cron header is not enough", () => {
  const previous = process.env.CRON_SECRET;
  process.env.CRON_SECRET = "cron-secret";
  try {
    assert.equal(
      isCronAuthorized(new Headers({ "x-vercel-cron": "1" })),
      false
    );
  } finally {
    if (previous === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
  }
});
