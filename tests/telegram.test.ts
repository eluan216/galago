import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { dispatchPlan } from "../lib/marketplace/place-order";
import { featureEsimEnabled, featureTelegramEnabled } from "../lib/product-flags";
import { validateTargetLink } from "../lib/security/http";
import { telegramMessagePayload } from "../lib/telegram/api";
import {
  TELEGRAM_COMMANDS,
  TELEGRAM_DESCRIPTION,
  TELEGRAM_SHORT_DESCRIPTION,
  balanceMessage,
  botFatherCommandLines,
  confirmOrderMessage,
  formatNairaKobo,
  formatUnitNaira,
  hashLinkCode,
  helpMessage,
  isLinkCode,
  isTelegramSecretToken,
  orderHoldKobo,
  parseCommand,
  parseQuantity,
  telegramDeepLink,
  webhookSecretsMatch,
} from "../lib/telegram/bot";
import {
  callbackDataFits,
  offerKeyboard,
  parseCallback,
  platformKeyboard,
  serviceKeyboard,
} from "../lib/telegram/catalog";

const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");

test("Telegram is live unless explicitly disabled, and eSIM stays opt-in", () => {
  const previousTelegram = process.env.NEXT_PUBLIC_FEATURE_TELEGRAM;
  const previousEsim = process.env.NEXT_PUBLIC_FEATURE_ESIM;
  delete process.env.NEXT_PUBLIC_FEATURE_TELEGRAM;
  delete process.env.NEXT_PUBLIC_FEATURE_ESIM;
  assert.equal(featureTelegramEnabled(), true);
  assert.equal(featureEsimEnabled(), false);
  process.env.NEXT_PUBLIC_FEATURE_TELEGRAM = "false";
  assert.equal(featureTelegramEnabled(), false);
  process.env.NEXT_PUBLIC_FEATURE_TELEGRAM = "true";
  assert.equal(featureTelegramEnabled(), true);
  process.env.NEXT_PUBLIC_FEATURE_ESIM = "true";
  assert.equal(featureEsimEnabled(), true);
  restoreEnv("NEXT_PUBLIC_FEATURE_TELEGRAM", previousTelegram);
  restoreEnv("NEXT_PUBLIC_FEATURE_ESIM", previousEsim);
});

test("wallet amounts keep kobo and order holds round up like hold_order", () => {
  assert.match(formatNairaKobo(150), /1\.50/);
  assert.match(formatNairaKobo(50), /0\.50/);
  assert.match(formatNairaKobo(666), /6\.66/);
  assert.equal(balanceMessage(150).includes("NGN"), false);
  assert.match(balanceMessage(150), /1\.50/);
  assert.equal(orderHoldKobo("0.6655", 1000), 666);
  assert.equal(orderHoldKobo("0.0001", 1), 1);
  assert.equal(orderHoldKobo("1.0001", 1), 2);
  assert.equal(orderHoldKobo(100, 2), 200);
  assert.equal(orderHoldKobo("10.5", 1), 11);
  assert.match(confirmOrderMessage({
    name: "Views",
    quantity: 1000,
    target: "https://example.com/video",
    totalKobo: orderHoldKobo("0.6655", 1000) || 0,
  }), /6\.66/);
  assert.match(formatUnitNaira("0.6655"), /0\.006655/);
});

test("commands, link codes, and webhook secrets are strict", () => {
  assert.equal(parseCommand("/orders")?.name, "orders");
  assert.equal(parseCommand("/order extra")?.name, "order");
  assert.equal(parseCommand("/balance@Galagobot")?.name, "balance");
  assert.equal(parseCommand("/start@Galagobot abc")?.argument, "abc");
  assert.equal(parseCommand("balance"), null);
  assert.equal(parseQuantity("1000"), 1000);
  assert.equal(parseQuantity("1e2"), null);
  assert.equal(parseQuantity("01"), null);

  const code = randomBytes(32).toString("base64url");
  assert.equal(code.length, 43);
  assert.equal(isLinkCode(code), true);
  assert.equal(isLinkCode(`${code}x`), false);
  assert.equal(hashLinkCode(code).length, 64);

  assert.equal(webhookSecretsMatch("same-secret", "same-secret"), true);
  assert.equal(webhookSecretsMatch("same-secret", "same-secreT"), false);
  assert.equal(webhookSecretsMatch("short", "same-secret"), false);
  assert.equal(webhookSecretsMatch(null, "same-secret"), false);
  assert.equal(isTelegramSecretToken("bad secret"), false);
  assert.equal(TELEGRAM_SHORT_DESCRIPTION.length <= 120, true);
  assert.equal(TELEGRAM_DESCRIPTION.length <= 512, true);
  for (const command of TELEGRAM_COMMANDS) {
    assert.match(command.command, /^[a-z0-9_]{1,32}$/);
    assert.equal(command.description.length >= 3 && command.description.length <= 256, true);
    assert.equal(helpMessage().includes(`/${command.command}`), true);
  }
});

test("catalog keyboards round-trip through callback data within Telegram limits", () => {
  const serviceId = "123e4567-e89b-12d3-a456-426614174000";
  const offerId = "123e4567-e89b-12d3-a456-426614174001";
  const platforms = platformKeyboard(
    [
      { id: "tiktok", name: "TikTok" },
      { id: "instagram", name: "Instagram" },
    ],
    0
  );
  const services = serviceKeyboard(
    "tiktok",
    [{ id: serviceId, name: "Views" }],
    0
  );
  const offers = offerKeyboard(
    "tiktok",
    serviceId,
    [{ id: offerId, name: "TikTok views · fast", rate_kobo: "0.6655" }],
    0
  );
  assert.ok(platforms && services && offers);
  const callbacks = [
    ...platforms.keyboard.inline_keyboard.flat(),
    ...services.keyboard.inline_keyboard.flat(),
    ...offers.keyboard.inline_keyboard.flat(),
  ];
  for (const button of callbacks) {
    assert.equal(button.text.length <= 64, true);
    assert.equal(callbackDataFits(button.callback_data), true);
    assert.notEqual(parseCallback(button.callback_data).type, "unknown");
  }
  assert.equal(parseCallback(`of:${offerId}`).type, "offer");
  assert.equal(parseCallback(`offer:${offerId}`).type, "offer");
  assert.equal(parseCallback("confirm_order").type, "confirm");
  assert.equal(parseCallback("cancel_order").type, "cancel");
  assert.deepEqual(parseCallback("np:1"), { type: "platforms", page: 1 });
});

test("outgoing Telegram messages stay plain text", () => {
  const payload = telegramMessagePayload(1, "Review https://example.com/a_b");
  assert.equal("parse_mode" in payload, false);
  assert.equal(payload.disable_web_page_preview, true);
});

test("target links reject credentials and link-local hosts", () => {
  assert.equal(validateTargetLink("https://example.com/post").ok, true);
  assert.equal(validateTargetLink("https://user:pass@example.com").ok, false);
  assert.equal(validateTargetLink("http://169.254.169.254/latest").ok, false);
  assert.equal(validateTargetLink("http://localhost/admin").ok, false);
  assert.equal(validateTargetLink("javascript:alert(1)").ok, false);
});

test("provider dispatch claims do not double-send a fresh or in-flight order", () => {
  assert.equal(dispatchPlan(null, null, 1_000), "claim");
  assert.equal(dispatchPlan("99", null, 1_000), "already");
  assert.equal(dispatchPlan(null, new Date(1_000).toISOString(), 30_000), "wait");
  assert.equal(dispatchPlan(null, new Date(1_000).toISOString(), 130_000), "reclaim");
});

test("README documents the BotFather profile and command list", () => {
  assert.equal(readme.includes(TELEGRAM_SHORT_DESCRIPTION), true);
  assert.equal(readme.includes(TELEGRAM_DESCRIPTION), true);
  for (const line of botFatherCommandLines().split("\n")) {
    assert.equal(readme.includes(line), true, line);
  }
  assert.equal(readme.includes("npm run telegram:register"), true);
});

test("deep links only use a safe bot username and a real link code", () => {
  const previous = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
  process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME = "@Galagobot";
  const code = randomBytes(32).toString("base64url");
  assert.equal(
    telegramDeepLink(code),
    `https://t.me/Galagobot?start=${code}`
  );
  assert.equal(telegramDeepLink("not-a-code"), null);
  process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME = "bad name";
  assert.equal(telegramDeepLink(code), null);
  restoreEnv("NEXT_PUBLIC_TELEGRAM_BOT_USERNAME", previous);
});

function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
