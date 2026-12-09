import assert from "node:assert/strict";
import testCase from "node:test";
import { matchesFiatDeposit } from "../lib/fiat/credit";

testCase("matches a Paystack deposit only for the same owner and amount", () => {
  assert.equal(
    matchesFiatDeposit(
      { user_id: "user-1", amount_kobo: 250_000 },
      "user-1",
      250_000
    ),
    true
  );
});

testCase("rejects a Paystack reference claimed by another user", () => {
  assert.equal(
    matchesFiatDeposit(
      { user_id: "user-1", amount_kobo: 250_000 },
      "user-2",
      250_000
    ),
    false
  );
});

testCase("rejects a Paystack reference with a different amount", () => {
  assert.equal(
    matchesFiatDeposit(
      { user_id: "user-1", amount_kobo: 250_000 },
      "user-1",
      300_000
    ),
    false
  );
});

testCase("rejects a missing deposit row", () => {
  assert.equal(matchesFiatDeposit(null, "user-1", 250_000), false);
});
