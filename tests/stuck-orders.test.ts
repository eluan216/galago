import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { NextRequest } from "next/server";
import { GET as adminStuck } from "../app/api/admin/orders/stuck/route";
import { GET as cronSync } from "../app/api/cron/orders-sync/route";
import {
  notifyStuckHeldOrders,
  stuckHeldAlertText,
} from "../lib/ops/alerts";
import {
  selectStuckHeldOrders,
  stuckHeldThresholdMinutes,
  type HeldOrderRow,
} from "../lib/ops/stuck-orders";
import { isAdminSecret, isAdminUserId, requireAdmin } from "../lib/security/admin";
import { isCronAuthorized } from "../lib/security/cron";

const SUPABASE_URL = "https://galago-test.supabase.co";
const NOW = Date.parse("2026-12-18T12:00:00.000Z");
const MINUTE = 60_000;

const ENV_KEYS = [
  "CRON_SECRET",
  "ADMIN_API_SECRET",
  "ADMIN_USER_IDS",
  "STUCK_HELD_MINUTES",
  "RESEND_API_KEY",
  "OPS_ALERT_EMAIL",
  "OPS_ALERT_FROM",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_ADMIN_CHAT_ID",
  "OWLET_ENABLED",
  "OWLET_API_KEY",
  "OWLET_API_URL",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
] as const;

let envQueue: Promise<unknown> = Promise.resolve();

function withEnv(patch: Record<string, string | undefined>, run: () => Promise<void>) {
  const execute = envQueue.then(async () => {
    const previous = new Map<string, string | undefined>();
    for (const key of ENV_KEYS) previous.set(key, process.env[key]);
    for (const key of ENV_KEYS) delete process.env[key];
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    try {
      await run();
    } finally {
      for (const [key, value] of previous) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
  envQueue = execute.then(
    () => undefined,
    () => undefined
  );
  return execute;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function heldRow(overrides: Partial<HeldOrderRow> & { created_at: string }): HeldOrderRow {
  return {
    id: "order-1",
    user_id: "user-1",
    status: "held",
    provider_order_id: null,
    amount_kobo: 250000,
    quantity: 1000,
    ...overrides,
  };
}

describe("stuck held orders", () => {
  test("threshold falls back to 15 minutes and clamps extremes", () => {
    assert.equal(stuckHeldThresholdMinutes({}), 15);
    assert.equal(stuckHeldThresholdMinutes({ STUCK_HELD_MINUTES: "nope" }), 15);
    assert.equal(stuckHeldThresholdMinutes({ STUCK_HELD_MINUTES: "0" }), 15);
    assert.equal(stuckHeldThresholdMinutes({ STUCK_HELD_MINUTES: "-4" }), 15);
    assert.equal(stuckHeldThresholdMinutes({ STUCK_HELD_MINUTES: "10" }), 10);
    assert.equal(stuckHeldThresholdMinutes({ STUCK_HELD_MINUTES: "999999" }), 60 * 24 * 30);
  });

  test("selects only undispatched held orders at least as old as the threshold", () => {
    const rows: HeldOrderRow[] = [
      heldRow({ id: "old", created_at: new Date(NOW - 15 * MINUTE).toISOString() }),
      heldRow({
        id: "just-under",
        created_at: new Date(NOW - 15 * MINUTE + 1).toISOString(),
      }),
      heldRow({
        id: "dispatched",
        created_at: new Date(NOW - 60 * MINUTE).toISOString(),
        provider_order_id: "8841",
      }),
      heldRow({
        id: "blank-provider",
        created_at: new Date(NOW - 20 * MINUTE).toISOString(),
        provider_order_id: "  ",
      }),
      heldRow({
        id: "processing",
        status: "processing",
        created_at: new Date(NOW - 60 * MINUTE).toISOString(),
      }),
      heldRow({
        id: "bad-date",
        created_at: "not-a-date",
      }),
      { id: " ", user_id: "user-1", status: "held", created_at: new Date(NOW - 60 * MINUTE).toISOString() },
    ];

    const selected = selectStuckHeldOrders(rows, NOW, 15 * MINUTE);
    assert.deepEqual(
      selected.map((order) => order.id),
      ["blank-provider", "old"]
    );
    assert.equal(selected[1]?.age_minutes, 15);
    assert.equal(selected[0]?.amount_kobo, 250000);
  });
});

describe("stuck order alerts", () => {
  const order = selectStuckHeldOrders(
    [heldRow({ id: "order-9", created_at: new Date(NOW - 40 * MINUTE).toISOString() })],
    NOW,
    15 * MINUTE
  );

  test("alert text names the order and omits target links", () => {
    const text = stuckHeldAlertText(order, 15);
    assert.match(text, /order-9/);
    assert.match(text, /stuck in held/);
    assert.doesNotMatch(text, /https?:\/\//);
    assert.doesNotMatch(text, /target/i);
  });

  test("skips every channel when alert env is unset", async () => {
    let called = false;
    const result = await notifyStuckHeldOrders(order, {
      thresholdMinutes: 15,
      env: {},
      fetchImpl: async () => {
        called = true;
        return jsonResponse({ id: "email" });
      },
    });
    assert.deepEqual(result, { email: "skipped", telegram: "skipped" });
    assert.equal(called, false);
  });

  test("sends email and telegram, and a failed email still tries telegram", async () => {
    const calls: string[] = [];
    const result = await notifyStuckHeldOrders(order, {
      thresholdMinutes: 15,
      env: {
        RESEND_API_KEY: "re_test",
        OPS_ALERT_EMAIL: "ops@galagong.com",
        OPS_ALERT_FROM: "Galago <alerts@galagong.com>",
        TELEGRAM_BOT_TOKEN: "bot-token",
        TELEGRAM_ADMIN_CHAT_ID: "-1005",
      },
      fetchImpl: async (input, init) => {
        const url = String(input);
        calls.push(url);
        const body = JSON.parse(String(init?.body));
        if (url.includes("api.resend.com")) {
          assert.equal(body.to[0], "ops@galagong.com");
          assert.equal(body.from, "Galago <alerts@galagong.com>");
          assert.match(body.text, /order-9/);
          return jsonResponse({ message: "no" }, 500);
        }
        assert.match(url, /bot-token/);
        assert.equal(body.chat_id, "-1005");
        assert.match(body.text, /order-9/);
        return jsonResponse({ ok: true });
      },
    });
    assert.deepEqual(result, { email: "failed", telegram: "sent" });
    assert.equal(calls.length, 2);
  });

  test("does not throw when the alert request rejects", async () => {
    const result = await notifyStuckHeldOrders(order, {
      env: { RESEND_API_KEY: "re_test", TELEGRAM_BOT_TOKEN: "bot", TELEGRAM_ADMIN_CHAT_ID: "abc" },
      fetchImpl: async () => {
        throw new Error("network down");
      },
    });
    assert.equal(result.email, "failed");
    assert.equal(result.telegram, "failed");
  });

  test("empty list does not send", async () => {
    let called = false;
    const result = await notifyStuckHeldOrders([], {
      env: { RESEND_API_KEY: "re_test" },
      fetchImpl: async () => {
        called = true;
        return jsonResponse({});
      },
    });
    assert.deepEqual(result, { email: "skipped", telegram: "skipped" });
    assert.equal(called, false);
  });
});

describe("ops auth guards", () => {
  test("admin secret and admin user id", async () => {
    await withEnv({ ADMIN_API_SECRET: "admin-secret", ADMIN_USER_IDS: "user-a, user-b" }, async () => {
      assert.equal(isAdminSecret(null), false);
      assert.equal(isAdminSecret("nope"), false);
      assert.equal(isAdminSecret("admin-secret"), true);
      assert.equal(isAdminUserId(null), false);
      assert.equal(isAdminUserId("user-c"), false);
      assert.equal(isAdminUserId("user-b"), true);
      assert.equal(
        requireAdmin({ userId: "user-c", adminSecretHeader: "nope" }),
        false
      );
      assert.equal(
        requireAdmin({ userId: "user-a", adminSecretHeader: null }),
        true
      );
    });
  });

  test("cron accepts the bearer secret or the admin secret", async () => {
    await withEnv({}, async () => {
      assert.equal(isCronAuthorized(new Headers()), false);
      assert.equal(
        isCronAuthorized(new Headers({ "x-vercel-cron": "1" })),
        false
      );
    });
    await withEnv({ CRON_SECRET: "cron-secret", ADMIN_API_SECRET: "admin-secret" }, async () => {
      assert.equal(
        isCronAuthorized(new Headers({ authorization: "Bearer cron-secret" })),
        true
      );
      assert.equal(
        isCronAuthorized(new Headers({ authorization: "Bearer wrong" })),
        false
      );
      assert.equal(
        isCronAuthorized(new Headers({ "x-vercel-cron": "1" })),
        false
      );
      assert.equal(
        isCronAuthorized(new Headers({ "x-galago-admin-secret": "admin-secret" })),
        true
      );
      assert.equal(
        isCronAuthorized(new Headers({ "x-galago-admin-secret": "wrong" })),
        false
      );
    });
  });

  test("empty ADMIN_USER_IDS fails closed for session admin ids", async () => {
    await withEnv({ ADMIN_USER_IDS: "" }, async () => {
      assert.equal(isAdminUserId("user-a"), false);
      assert.equal(requireAdmin({ userId: "user-a" }), false);
    });
  });
});

describe("orders sync and stuck-order routes", () => {
  const oldCreated = new Date(Date.now() - 30 * MINUTE).toISOString();
  const freshCreated = new Date().toISOString();

  function installFetch(options?: { failStuck?: boolean; owletStatus?: string }) {
    const calls: string[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("api.resend.com")) {
        return jsonResponse({ message: "rejected" }, 503);
      }
      if (url.includes("api.telegram.org")) {
        return jsonResponse({ ok: true, result: { message_id: 1 } });
      }
      if (url.includes("theowlet.com")) {
        const body = String(init?.body || "");
        if (body.includes("action=balance")) {
          return jsonResponse({ balance: "25000", currency: "NGN" });
        }
        if (body.includes("orders=")) {
          return jsonResponse({
            "55": { status: options?.owletStatus ?? "Completed" },
          });
        }
        return jsonResponse({ status: options?.owletStatus ?? "Completed" });
      }
      if (url.includes("/rest/v1/provider_balance_alerts")) {
        return jsonResponse([{ id: true }]);
      }
      if (url.includes("/rest/v1/rpc/")) {
        return jsonResponse({ ok: true });
      }
      if (url.includes("/rest/v1/orders")) {
        if (url.includes("not.is.null")) {
          return jsonResponse([
            {
              id: "open-1",
              user_id: "user-1",
              status: "processing",
              quantity: 100,
              provider_order_id: "55",
            },
          ]);
        }
        if (url.includes("provider_order_id=is.null")) {
          if (options?.failStuck) {
            return jsonResponse({ message: "db down" }, 500);
          }
          return jsonResponse([
            {
              id: "stuck-1",
              user_id: "user-2",
              status: "held",
              created_at: oldCreated,
              provider_order_id: null,
              amount_kobo: 150000,
              quantity: 500,
            },
            {
              id: "fresh-1",
              user_id: "user-2",
              status: "held",
              created_at: freshCreated,
              provider_order_id: null,
              amount_kobo: 100,
              quantity: 10,
            },
          ]);
        }
      }
      throw new Error(`unexpected fetch ${init?.method || "GET"} ${url}`);
    }) as typeof fetch;
    return {
      calls,
      restore: () => {
        globalThis.fetch = original;
      },
    };
  }

  const supabaseEnv = {
    NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-test",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test",
    STUCK_HELD_MINUTES: "15",
  };

  test("cron rejects missing and wrong credentials", async () => {
    await withEnv({}, async () => {
      const missing = await cronSync(
        new NextRequest("http://localhost/api/cron/orders-sync")
      );
      assert.equal(missing.status, 401);
    });
    await withEnv({ CRON_SECRET: "cron-secret" }, async () => {
      const wrong = await cronSync(
        new NextRequest("http://localhost/api/cron/orders-sync", {
          headers: { authorization: "Bearer nope" },
        })
      );
      assert.equal(wrong.status, 401);
    });
  });

  test("cron reports stuck held orders when owlet is off and still returns them if the alert fails", async () => {
    await withEnv(
      {
        ...supabaseEnv,
        CRON_SECRET: "cron-secret",
        RESEND_API_KEY: "re_test",
        TELEGRAM_BOT_TOKEN: "bot-token",
        TELEGRAM_ADMIN_CHAT_ID: "4242",
      },
      async () => {
        const fetchMock = installFetch();
        try {
          const response = await cronSync(
            new NextRequest("http://localhost/api/cron/orders-sync", {
              headers: { authorization: "Bearer cron-secret" },
            })
          );
          const body = await response.json();
          assert.equal(response.status, 200);
          assert.equal(body.skipped, true);
          assert.equal(body.reason, "fulfillment_off");
          assert.equal(body.stuck_held.ok, true);
          assert.equal(body.stuck_held.count, 1);
          assert.equal(body.stuck_held.orders[0].id, "stuck-1");
          assert.equal(body.stuck_held.orders[0].amount_kobo, 150000);
          assert.equal(body.alert.email, "failed");
          assert.equal(body.alert.telegram, "sent");
          assert.equal(JSON.stringify(body).includes("re_test"), false);
          assert.equal(JSON.stringify(body).includes("service-role-test"), false);
          assert.equal(
            fetchMock.calls.some((url) => url.includes("not.is.null")),
            false
          );
        } finally {
          fetchMock.restore();
        }
      }
    );
  });

  test("cron still settles provider orders when the stuck-order query fails", async () => {
    await withEnv(
      {
        ...supabaseEnv,
        CRON_SECRET: "cron-secret",
        OWLET_ENABLED: "true",
        OWLET_API_KEY: "owlet-key",
      },
      async () => {
        const fetchMock = installFetch({ failStuck: true, owletStatus: "Completed" });
        try {
          const response = await cronSync(
            new NextRequest("http://localhost/api/cron/orders-sync", {
              headers: { authorization: "Bearer cron-secret" },
            })
          );
          const body = await response.json();
          assert.equal(response.status, 200);
          assert.equal(body.stuck_held.ok, false);
          assert.equal(body.scanned, 1);
          assert.equal(body.results[0].action, "settle");
          assert.equal(body.alert.email, "skipped");
          assert.equal(
            fetchMock.calls.some((url) => url.includes("/rpc/complete_order")),
            true
          );
        } finally {
          fetchMock.restore();
        }
      }
    );
  });

  test("admin stuck-order route requires the admin secret and lists held orders", async () => {
    await withEnv({ ...supabaseEnv, ADMIN_API_SECRET: "admin-secret" }, async () => {
      const denied = await adminStuck(
        new NextRequest("http://localhost/api/admin/orders/stuck")
      );
      assert.equal(denied.status, 403);

      const wrong = await adminStuck(
        new NextRequest("http://localhost/api/admin/orders/stuck", {
          headers: { "x-galago-admin-secret": "nope" },
        })
      );
      assert.equal(wrong.status, 403);

      const fetchMock = installFetch();
      try {
        const allowed = await adminStuck(
          new NextRequest("http://localhost/api/admin/orders/stuck", {
            headers: { "x-galago-admin-secret": "admin-secret" },
          })
        );
        const body = await allowed.json();
        assert.equal(allowed.status, 200);
        assert.equal(body.count, 1);
        assert.equal(body.orders[0].id, "stuck-1");
        assert.equal(body.threshold_minutes, 15);
      } finally {
        fetchMock.restore();
      }
    });
  });
});

describe("security definer migration", () => {
  const sql = readFileSync(
    new URL(
      "../supabase/migrations/20261218180000_lock_security_definer_functions.sql",
      import.meta.url
    ),
    "utf8"
  );

  test("locks handle_new_user and does not expose it to client roles", () => {
    assert.match(sql, /set search_path = ''/);
    assert.match(sql, /insert into public\.profiles/);
    assert.match(sql, /insert into public\.wallets/);
    assert.match(
      sql,
      /revoke all on function public\.handle_new_user\(\) from public, anon, authenticated/
    );
    assert.match(
      sql,
      /grant execute on function public\.handle_new_user\(\) to supabase_auth_admin/
    );
    assert.doesNotMatch(
      sql,
      /grant execute on function public\.handle_new_user\(\) to (anon|authenticated|public)/i
    );
    assert.match(sql, /on auth\.users/);
    for (const name of [
      "hold_order",
      "complete_order",
      "release_order",
      "credit_wallet",
      "settle_partial_order",
      "consume_auth_attempt",
      "link_telegram_account",
      "esim_start_purchase",
      "vtpass_start_purchase",
    ]) {
      assert.match(
        sql,
        new RegExp(`revoke all on function public\\.${name}\\(`)
      );
    }
  });
});
