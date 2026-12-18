import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import {
  BOOTSTRAP_ADMIN_USER_ID,
  evaluateRoleChange,
  isAdminUserId,
  isAuthorizedAdminUser,
  requireAdmin,
} from "../lib/security/admin";

const OTHER_ADMIN = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const REGULAR_USER = "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";

async function withAdminIds(value: string | undefined, run: () => Promise<void> | void) {
  const previous = process.env.ADMIN_USER_IDS;
  if (value === undefined) delete process.env.ADMIN_USER_IDS;
  else process.env.ADMIN_USER_IDS = value;
  try {
    await run();
  } finally {
    if (previous === undefined) delete process.env.ADMIN_USER_IDS;
    else process.env.ADMIN_USER_IDS = previous;
  }
}

describe("dashboard admin authorization", () => {
  test("bootstrap ids and profiles.role admin are accepted", async () => {
    await withAdminIds(BOOTSTRAP_ADMIN_USER_ID, async () => {
      assert.equal(
        await isAuthorizedAdminUser(BOOTSTRAP_ADMIN_USER_ID, async () => "user"),
        true
      );
      assert.equal(
        await isAuthorizedAdminUser(OTHER_ADMIN, async () => "admin"),
        true
      );
    });
  });

  test("non-admins are denied and empty bootstrap list still allows profile admins", async () => {
    await withAdminIds("", async () => {
      assert.equal(isAdminUserId(BOOTSTRAP_ADMIN_USER_ID), false);
      assert.equal(
        await isAuthorizedAdminUser(REGULAR_USER, async () => "user"),
        false
      );
      assert.equal(
        await isAuthorizedAdminUser(OTHER_ADMIN, async () => "admin"),
        true
      );
      assert.equal(
        await isAuthorizedAdminUser(null, async () => "admin"),
        false
      );
    });
  });

  test("profile lookup failures fail closed", async () => {
    await withAdminIds("", async () => {
      assert.equal(
        await isAuthorizedAdminUser(OTHER_ADMIN, async () => {
          throw new Error("db down");
        }),
        false
      );
    });
  });

  test("ops secret helper still fails closed without credentials", async () => {
    await withAdminIds("", async () => {
      assert.equal(requireAdmin({ userId: OTHER_ADMIN }), false);
    });
  });
});

describe("admin role change guards", () => {
  test("promote and demote succeed for ordinary accounts", async () => {
    await withAdminIds(BOOTSTRAP_ADMIN_USER_ID, async () => {
      assert.deepEqual(
        evaluateRoleChange({
          actorUserId: BOOTSTRAP_ADMIN_USER_ID,
          targetUserId: REGULAR_USER,
          nextRole: "admin",
          currentRole: "user",
        }),
        { ok: true, targetUserId: REGULAR_USER, nextRole: "admin" }
      );
      assert.deepEqual(
        evaluateRoleChange({
          actorUserId: BOOTSTRAP_ADMIN_USER_ID,
          targetUserId: OTHER_ADMIN,
          nextRole: "user",
          currentRole: "admin",
        }),
        { ok: true, targetUserId: OTHER_ADMIN, nextRole: "user" }
      );
    });
  });

  test("rejects self-demotion, bootstrap demotion, bad ids, and bad roles", async () => {
    await withAdminIds(BOOTSTRAP_ADMIN_USER_ID, async () => {
      assert.equal(
        evaluateRoleChange({
          actorUserId: OTHER_ADMIN,
          targetUserId: OTHER_ADMIN,
          nextRole: "user",
          currentRole: "admin",
        }).ok,
        false
      );
      assert.equal(
        evaluateRoleChange({
          actorUserId: OTHER_ADMIN,
          targetUserId: BOOTSTRAP_ADMIN_USER_ID,
          nextRole: "user",
          currentRole: "admin",
        }).ok,
        false
      );
      assert.equal(
        evaluateRoleChange({
          actorUserId: BOOTSTRAP_ADMIN_USER_ID,
          targetUserId: "not-a-uuid",
          nextRole: "admin",
          currentRole: "user",
        }).ok,
        false
      );
      assert.equal(
        evaluateRoleChange({
          actorUserId: BOOTSTRAP_ADMIN_USER_ID,
          targetUserId: REGULAR_USER,
          nextRole: "reseller",
          currentRole: "user",
        }).ok,
        false
      );
      assert.equal(
        evaluateRoleChange({
          actorUserId: BOOTSTRAP_ADMIN_USER_ID,
          targetUserId: REGULAR_USER,
          nextRole: "user",
          currentRole: "merchant",
        }).ok,
        false
      );
      assert.equal(
        evaluateRoleChange({
          actorUserId: BOOTSTRAP_ADMIN_USER_ID,
          targetUserId: REGULAR_USER,
          nextRole: "admin",
          currentRole: null,
        }).ok,
        false
      );
    });
  });
});

describe("admin role route wiring", () => {
  test("role route requires dashboard admin, rate limits, and service-role updates", () => {
    const route = readFileSync("app/api/admin/users/[id]/role/route.ts", "utf8");
    assert.match(route, /requireDashboardAdmin/);
    assert.match(route, /evaluateRoleChange/);
    assert.match(route, /rateLimit/);
    assert.match(route, /createAdminClient/);
    assert.match(route, /admin_audit_log/);
    assert.match(route, /from\("profiles"\)/);
  });
});
