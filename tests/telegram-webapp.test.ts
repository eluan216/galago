import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { NextRequest } from "next/server";
import { POST as sessionPost } from "../app/api/telegram/webapp/session/route";
import { POST as orderPost } from "../app/api/telegram/webapp/order/route";
import {
  authFailureStatus,
  cleanSearchQuery,
  parseMiniAppOrder,
  readPlatformFilter,
  verifyTelegramInitData,
  WEBAPP_AUTH_MAX_AGE_SEC,
} from "../lib/telegram/webapp";

const BOT_TOKEN = "123456:TEST_TOKEN";

function signInitData(fields: Record<string, string>, token = BOT_TOKEN): string {
  const dataCheck = Object.keys(fields)
    .sort()
    .map((key) => `${key}=${fields[key]}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const hash = createHmac("sha256", secret).update(dataCheck).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}

function userField(id = 424242): string {
  return JSON.stringify({
    id,
    first_name: "Ada Lovelace",
    username: "ada_galago",
  });
}

test("Telegram initData verifies the signed user and rejects tampering or stale sessions", () => {
  const now = 1_700_000_000;
  const initData = signInitData({
    auth_date: String(now),
    query_id: "AAE",
    user: userField(),
  });
  const verified = verifyTelegramInitData(initData, BOT_TOKEN, now);
  assert.equal(verified.ok, true);
  if (!verified.ok) return;
  assert.equal(verified.user.id, "424242");
  assert.equal(verified.user.username, "ada_galago");
  assert.equal(verified.user.firstName, "Ada Lovelace");

  const params = new URLSearchParams(initData);
  params.set("user", userField(999));
  const tampered = verifyTelegramInitData(params.toString(), BOT_TOKEN, now);
  assert.equal(tampered.ok, false);
  if (!tampered.ok) assert.equal(tampered.reason, "bad_hash");

  const wrongToken = verifyTelegramInitData(initData, "999:OTHER", now);
  assert.equal(wrongToken.ok, false);
  if (!wrongToken.ok) assert.equal(wrongToken.reason, "bad_hash");

  const stale = verifyTelegramInitData(initData, BOT_TOKEN, now + WEBAPP_AUTH_MAX_AGE_SEC + 5);
  assert.equal(stale.ok, false);
  if (!stale.ok) assert.equal(stale.reason, "stale");

  const future = verifyTelegramInitData(
    signInitData({ auth_date: String(now + 120), user: userField() }),
    BOT_TOKEN,
    now
  );
  assert.equal(future.ok, false);
  if (!future.ok) assert.equal(future.reason, "stale");

  const missingUser = verifyTelegramInitData(
    signInitData({ auth_date: String(now) }),
    BOT_TOKEN,
    now
  );
  assert.equal(missingUser.ok, false);
  if (!missingUser.ok) assert.equal(missingUser.reason, "missing_user");

  const missingToken = verifyTelegramInitData(initData, "", now);
  assert.equal(missingToken.ok, false);
  if (!missingToken.ok) assert.equal(authFailureStatus(missingToken.reason), 503);

  const badUser = verifyTelegramInitData(
    signInitData({
      auth_date: String(now),
      user: JSON.stringify({ id: "424242" }),
    }),
    BOT_TOKEN,
    now
  );
  assert.equal(badUser.ok, false);
  if (!badUser.ok) assert.equal(badUser.reason, "bad_user");
});

test("Mini App order validation ignores a client-supplied Telegram user id", () => {
  const now = 1_700_000_000;
  const initData = signInitData({ auth_date: String(now), user: userField(42) });
  const offerId = "123e4567-e89b-12d3-a456-426614174000";
  const idempotencyKey = "123e4567-e89b-12d3-a456-426614174099";
  const parsed = parseMiniAppOrder({
    initData,
    offerId,
    quantity: 1000,
    targetLink: "https://example.com/post",
    idempotencyKey,
    telegramUserId: "999999",
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.order.offerId, offerId);
  assert.equal(parsed.order.quantity, 1000);
  assert.equal(parsed.order.idempotencyKey, idempotencyKey);
  assert.equal("telegramUserId" in parsed.order, false);
  assert.equal(JSON.stringify(parsed).includes("999999"), false);

  assert.equal(parseMiniAppOrder({ initData, offerId, quantity: 1.5, targetLink: "https://example.com", idempotencyKey }).ok, false);
  assert.equal(parseMiniAppOrder({ initData, offerId: "nope", quantity: 10, targetLink: "https://example.com", idempotencyKey }).ok, false);
  assert.equal(parseMiniAppOrder({ initData, offerId, quantity: 10, targetLink: "javascript:alert(1)", idempotencyKey }).ok, false);
  assert.equal(parseMiniAppOrder({ initData, offerId, quantity: 10, targetLink: "https://example.com", idempotencyKey: "not-a-uuid" }).ok, false);
  assert.equal(parseMiniAppOrder({ telegramUserId: "42", offerId, quantity: 10, targetLink: "https://example.com", idempotencyKey }).ok, false);
  assert.equal(cleanSearchQuery("  tiktok_% "), "tiktok");
  assert.equal(readPlatformFilter("Instagram").ok, true);
  assert.equal(readPlatformFilter("../etc").ok, false);
  assert.equal(readPlatformFilter(undefined).ok, true);
});

test("Mini App routes reject unsigned initData before using a forged user id", async () => {
  const previousToken = process.env.TELEGRAM_BOT_TOKEN;
  const previousFlag = process.env.NEXT_PUBLIC_FEATURE_TELEGRAM;
  process.env.TELEGRAM_BOT_TOKEN = BOT_TOKEN;
  delete process.env.NEXT_PUBLIC_FEATURE_TELEGRAM;

  const body = JSON.stringify({
    initData: "auth_date=1700000000&user=%7B%22id%22%3A1%7D&hash=ab",
    telegramUserId: "999999",
    offerId: "123e4567-e89b-12d3-a456-426614174000",
    quantity: 10,
    targetLink: "https://example.com/post",
    idempotencyKey: "123e4567-e89b-12d3-a456-426614174099",
  });
  const sessionResponse = await sessionPost(
    new NextRequest("https://galago.test/api/telegram/webapp/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    })
  );
  const orderResponse = await orderPost(
    new NextRequest("https://galago.test/api/telegram/webapp/order", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    })
  );
  assert.equal(sessionResponse.status, 401);
  assert.equal(orderResponse.status, 401);
  const sessionBody = await sessionResponse.json();
  const orderBody = await orderResponse.json();
  assert.equal(JSON.stringify(sessionBody).includes("999999"), false);
  assert.equal(JSON.stringify(orderBody).includes("999999"), false);

  if (previousToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
  else process.env.TELEGRAM_BOT_TOKEN = previousToken;
  if (previousFlag === undefined) delete process.env.NEXT_PUBLIC_FEATURE_TELEGRAM;
  else process.env.NEXT_PUBLIC_FEATURE_TELEGRAM = previousFlag;
});
