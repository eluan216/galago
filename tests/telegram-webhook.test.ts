import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { NextRequest } from "next/server";
import { POST } from "../app/api/telegram/webhook/route";

const SECRET = "webhook-secret-1";
const USER_ID = 424242;
const SUPABASE_URL = "https://galago-test.supabase.co";

type TelegramCall = { method: string; body: Record<string, unknown> };

const calls: TelegramCall[] = [];
let failHtmlEdit = false;

function tableRows(table: string): unknown[] {
  if (table === "telegram_accounts") {
    return [{ user_id: "user-1", chat_id: String(USER_ID) }];
  }
  if (table === "telegram_chat_sessions") {
    return [{ state: {} }];
  }
  if (table === "wallets") {
    return [{ balance_kobo: 691500 }];
  }
  if (table === "services") {
    return [{ platform_id: "tiktok" }];
  }
  if (table === "platforms") {
    return [{ id: "tiktok", name: "TikTok" }];
  }
  return [];
}

function installFetch() {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("api.telegram.org")) {
      const method = url.split("/").pop() || "";
      const body = JSON.parse(String(init?.body || "{}")) as Record<string, unknown>;
      calls.push({ method, body });
      if (failHtmlEdit && method === "editMessageText" && body.parse_mode === "HTML") {
        return new Response(
          JSON.stringify({
            ok: false,
            description:
              'Bad Request: can\'t parse entities: Unsupported start tag "b" at byte offset 0',
          }),
          { status: 400, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({ ok: true, result: { message_id: body.message_id || 90 } }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }

    if (url.startsWith(`${SUPABASE_URL}/rest/v1/`)) {
      const table = new URL(url).pathname.split("/").pop() || "";
      return new Response(JSON.stringify(tableRows(table)), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    throw new Error(`unexpected fetch ${init?.method || "GET"} ${url}`);
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
}

function useBotEnv() {
  const previous = {
    secret: process.env.TELEGRAM_WEBHOOK_SECRET,
    token: process.env.TELEGRAM_BOT_TOKEN,
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.SUPABASE_SERVICE_ROLE_KEY,
  };
  process.env.TELEGRAM_WEBHOOK_SECRET = SECRET;
  process.env.TELEGRAM_BOT_TOKEN = "123456:TEST";
  process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_URL;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-test";
  return () => {
    restoreEnv("TELEGRAM_WEBHOOK_SECRET", previous.secret);
    restoreEnv("TELEGRAM_BOT_TOKEN", previous.token);
    restoreEnv("NEXT_PUBLIC_SUPABASE_URL", previous.url);
    restoreEnv("SUPABASE_SERVICE_ROLE_KEY", previous.key);
  };
}

function callbackRequest(data: string, id = "cb-1") {
  return new NextRequest("https://galagong.com/api/telegram/webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-telegram-bot-api-secret-token": SECRET,
    },
    body: JSON.stringify({
      callback_query: {
        id,
        from: { id: USER_ID, username: "ada" },
        data,
        message: {
          message_id: 77,
          chat: { id: USER_ID, type: "private" },
        },
      },
    }),
  });
}

function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

describe("telegram webhook home buttons", { concurrency: 1 }, () => {
  test("Services, Balance, My Orders, and New Order edit the card before answering", async () => {
    const restoreEnvVars = useBotEnv();
    failHtmlEdit = false;
    const restoreFetch = installFetch();
    const cases = [
      {
        data: "svcs",
        text: "<b>Services</b>",
        also: "Airtime",
        homeKeyboard: true,
      },
      {
        data: "bal",
        text: "<b>Wallet balance</b>",
        also: "6,915.00",
        homeKeyboard: true,
      },
      {
        data: "ords",
        text: "<b>Recent orders</b>",
        also: "New Order",
        homeKeyboard: true,
      },
      {
        data: "np:0",
        text: "<b>Choose a platform</b>",
        also: "Popular platforms first.",
        homeKeyboard: false,
      },
    ];

    try {
      for (const [index, item] of cases.entries()) {
        calls.length = 0;
        const response = await POST(callbackRequest(item.data, `cb-${index}`));
        assert.equal(response.status, 200, await response.clone().text());
        const methods = calls.map((call) => call.method);
        assert.deepEqual(methods, ["editMessageText", "answerCallbackQuery"]);
        const edit = calls[0]?.body;
        assert.equal(typeof edit?.text, "string");
        assert.equal(String(edit?.text).includes(item.text), true, item.data);
        assert.equal(String(edit?.text).includes(item.also), true, item.data);
        assert.equal(edit?.parse_mode, "HTML");
        assert.equal(edit?.message_id, 77);
        const markup = JSON.stringify(edit?.reply_markup);
        if (item.homeKeyboard) {
          assert.equal(markup.includes('"callback_data":"svcs"'), true);
          assert.equal(markup.includes('"callback_data":"bal"'), true);
          assert.equal(markup.includes('"callback_data":"ords"'), true);
          assert.equal(markup.includes('"callback_data":"np:0"'), true);
        } else {
          assert.equal(markup.includes("TikTok"), true);
          assert.equal(markup.includes('"callback_data":"pf:tiktok:0"'), true);
        }
        const answer = calls[1]?.body;
        assert.equal(answer?.callback_query_id, `cb-${index}`);
        assert.equal(Object.hasOwn(answer || {}, "text"), false);
      }
    } finally {
      restoreFetch();
      failHtmlEdit = false;
      restoreEnvVars();
    }
  });

  test("a rejected HTML edit still shows the Services card as plain text", async () => {
    const restoreEnvVars = useBotEnv();
    failHtmlEdit = true;
    const restoreFetch = installFetch();
    calls.length = 0;

    try {
      const response = await POST(callbackRequest("svcs", "cb-plain"));
      assert.equal(response.status, 200, await response.clone().text());
      assert.deepEqual(
        calls.map((call) => call.method),
        ["editMessageText", "editMessageText", "answerCallbackQuery"]
      );
      assert.equal(calls[0]?.body.parse_mode, "HTML");
      assert.equal(calls[1]?.body.parse_mode, undefined);
      assert.equal(String(calls[1]?.body.text).includes("<b>"), false);
      assert.equal(String(calls[1]?.body.text).includes("Airtime"), true);
      assert.equal(String(calls[1]?.body.text).includes("Services"), true);
      assert.equal(calls[2]?.body.callback_query_id, "cb-plain");
    } finally {
      restoreFetch();
      failHtmlEdit = false;
      restoreEnvVars();
    }
  });

  test("a callback with no data tells the user instead of answering silently", async () => {
    const restoreEnvVars = useBotEnv();
    const restoreFetch = installFetch();
    calls.length = 0;

    try {
      const response = await POST(
        new NextRequest("https://galagong.com/api/telegram/webhook", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-telegram-bot-api-secret-token": SECRET,
          },
          body: JSON.stringify({
            callback_query: {
              id: "cb-empty",
              from: { id: USER_ID },
              message: { message_id: 77, chat: { id: USER_ID, type: "private" } },
            },
          }),
        })
      );
      assert.equal(response.status, 200);
      assert.equal(calls.length, 1);
      assert.equal(calls[0]?.method, "answerCallbackQuery");
      assert.equal(calls[0]?.body.text, "This button is no longer available.");
    } finally {
      restoreFetch();
      restoreEnvVars();
    }
  });
});
