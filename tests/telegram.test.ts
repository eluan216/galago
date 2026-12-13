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
  botFatherCommandLines,
  confirmOrderMessage,
  extractLinkCode,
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
  telegramMiniAppUrl,
  webhookSecretsMatch,
} from "../lib/telegram/bot";
import {
  balanceMessage,
  escapeHtml,
  homeMenuCard,
  ordersCard,
  servicesMessage,
} from "../lib/telegram/cards";
import {
  callbackDataFits,
  homeKeyboard,
  isCallbackButton,
  offerKeyboard,
  parseCallback,
  platformKeyboard,
  serviceKeyboard,
} from "../lib/telegram/catalog";

const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const registerScript = readFileSync(
  new URL("../scripts/register-telegram.ts", import.meta.url),
  "utf8"
);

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
  assert.equal(parseQuantity("1000000000"), 1000000000);
  assert.equal(parseQuantity("1000000001"), null);
  assert.deepEqual(parseCallback("qn:1000"), { type: "quantity", quantity: 1000 });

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
    assert.equal(command.description.length >= 3 && command.description.length <= 22, true);
    assert.equal(helpMessage().includes(`/${command.command}`), true);
  }
  assert.equal(extractLinkCode(`/start ${code}`), code);
  assert.equal(extractLinkCode(code), code);
  assert.equal(extractLinkCode("not-a-code"), null);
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
    assert.equal(isCallbackButton(button), true);
    if (!isCallbackButton(button)) continue;
    assert.equal(callbackDataFits(button.callback_data), true);
    assert.notEqual(parseCallback(button.callback_data).type, "unknown");
  }
  assert.equal(platforms.keyboard.inline_keyboard[0]?.length, 2);
  assert.equal(platforms.keyboard.inline_keyboard[0]?.[0]?.text.includes("Instagram"), true);
  assert.equal(parseCallback(`of:${offerId}`).type, "offer");
  assert.equal(parseCallback(`offer:${offerId}`).type, "offer");
  assert.equal(parseCallback("confirm_order").type, "confirm");
  assert.equal(parseCallback("cancel_order").type, "cancel");
  assert.deepEqual(parseCallback("np:1"), { type: "platforms", page: 1 });
});

test("outgoing Telegram cards use escaped HTML", () => {
  const payload = telegramMessagePayload(1, "Review https://example.com/a_b");
  assert.equal(payload.parse_mode, "HTML");
  assert.equal(payload.disable_web_page_preview, true);
  assert.equal(escapeHtml(`<b>x</b> & "y"`), "&lt;b&gt;x&lt;/b&gt; &amp; &quot;y&quot;");
  const review = confirmOrderMessage({
    name: "<script>",
    quantity: 1000,
    target: "https://example.com/?a=1&b=2",
    totalKobo: 666,
  });
  assert.equal(review.includes("<script>"), false);
  assert.equal(review.includes("&amp;"), true);
  assert.equal(review.includes("<b>Review order</b>"), true);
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

test("platform grids are two columns, popular-first, and keep compact pager controls", () => {
  const rows = [
    { id: "deezer", name: "Deezer" },
    { id: "audiomack", name: "Audiomack" },
    { id: "instagram", name: "Instagram" },
    { id: "tiktok", name: "TikTok" },
    { id: "youtube", name: "YouTube" },
    { id: "x-twitter", name: "X (Twitter)" },
    { id: "facebook", name: "Facebook" },
    { id: "spotify", name: "Spotify" },
    { id: "telegram", name: "Telegram" },
  ];
  const first = platformKeyboard(rows, 0);
  const second = platformKeyboard(rows, 1);
  assert.ok(first && second);
  const firstLabels = first.keyboard.inline_keyboard.flat().map((button) => button.text);
  const secondLabels = second.keyboard.inline_keyboard.flat().map((button) => button.text);
  assert.equal(first.keyboard.inline_keyboard[0]?.length, 2);
  assert.equal(firstLabels[0]?.includes("Instagram"), true);
  assert.equal(firstLabels[1]?.includes("TikTok"), true);
  assert.equal(firstLabels.includes("◀ Prev"), true);
  assert.equal(firstLabels.includes("1/2"), true);
  assert.equal(firstLabels.includes("Next ▶"), true);
  assert.equal(firstLabels.includes("🏠 Menu"), true);
  assert.equal(firstLabels.includes("✖ Cancel"), true);
  assert.equal(firstLabels.includes("← Back"), true);
  assert.equal(firstLabels.some((label) => label.includes("Deezer")), false);
  assert.equal(secondLabels.some((label) => label.includes("Deezer")), true);
  assert.equal(secondLabels.includes("2/2"), true);
  for (const button of [...first.keyboard.inline_keyboard, ...second.keyboard.inline_keyboard].flat()) {
    assert.equal(isCallbackButton(button), true);
    if (!isCallbackButton(button)) continue;
    assert.equal(callbackDataFits(button.callback_data), true);
    assert.notEqual(parseCallback(button.callback_data).type, "unknown");
  }
});

test("home menu opens the real Galago site over https", () => {
  const previous = process.env.NEXT_PUBLIC_APP_URL;
  process.env.NEXT_PUBLIC_APP_URL = "https://galago.example";
  const keyboard = homeKeyboard({ webAppUrl: telegramMiniAppUrl(), pendingConfirm: false });
  const launch = keyboard.inline_keyboard.flat().find((button) => "web_app" in button);
  assert.ok(launch && "web_app" in launch);
  assert.equal(launch.web_app.url, "https://galago.example");
  assert.equal(launch.web_app.url.includes("/telegram-app"), false);
  assert.equal(launch.text, "✨ Open Galago App");
  process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
  assert.equal(telegramMiniAppUrl(), null);
  restoreEnv("NEXT_PUBLIC_APP_URL", previous);
});

test("home cards stay inside Telegram's HTML subset", () => {
  const cards = [
    servicesMessage(),
    balanceMessage(691500),
    homeMenuCard(691500),
    ordersCard([
      {
        id: "abcdef12-0000-0000-0000-000000000000",
        status: "failed <hold> & refund",
        quantity: 100,
        amountKobo: 1000,
        createdAt: "2024-11-22T00:01:00.000Z",
      },
    ]),
  ];
  for (const card of cards) {
    assert.equal(telegramHtmlError(card), null, card);
  }
  assert.equal(servicesMessage().includes("<b>Services</b>"), true);
  assert.equal(servicesMessage().includes("Airtime"), true);
});

test("README documents the BotFather profile and command list", () => {
  assert.equal(readme.includes(TELEGRAM_SHORT_DESCRIPTION), true);
  assert.equal(readme.includes(TELEGRAM_DESCRIPTION), true);
  for (const line of botFatherCommandLines().split("\n")) {
    assert.equal(readme.includes(line), true, line);
  }
  assert.equal(readme.includes("npm run telegram:register"), true);
  assert.equal(registerScript.includes("setChatMenuButton"), true);
  assert.equal(registerScript.includes("web_app: { url: appUrl }"), true);
  assert.equal(registerScript.includes("/telegram-app"), false);
  assert.equal(registerScript.includes("setMyCommands"), true);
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

const TELEGRAM_HTML_TAGS = new Set([
  "b",
  "strong",
  "i",
  "em",
  "u",
  "ins",
  "s",
  "strike",
  "del",
  "code",
  "pre",
  "a",
  "span",
  "tg-spoiler",
  "blockquote",
  "tg-emoji",
]);

function telegramHtmlError(text: string): string | null {
  const stack: string[] = [];
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char === "&") {
      const semi = text.indexOf(";", index);
      const entity = semi === -1 ? "" : text.slice(index, semi + 1);
      const named = entity === "&lt;" || entity === "&gt;" || entity === "&amp;" || entity === "&quot;";
      const numeric = /^&#\d+;$/.test(entity) || /^&#x[0-9a-f]+;$/i.test(entity);
      if (!named && !numeric) return `bad entity at ${index}`;
      index = semi + 1;
      continue;
    }
    if (char === "<") {
      const end = text.indexOf(">", index);
      if (end === -1) return "unclosed tag";
      const raw = text.slice(index + 1, end);
      const closing = raw.startsWith("/");
      const name = (closing ? raw.slice(1) : raw).split(/\s/)[0]?.toLowerCase() || "";
      if (!TELEGRAM_HTML_TAGS.has(name)) return `unsupported tag ${name}`;
      if (!closing) stack.push(name);
      else if (stack.pop() !== name) return `mismatched ${name}`;
      index = end + 1;
      continue;
    }
    if (char === ">") return `raw > at ${index}`;
    index += 1;
  }
  return stack.length ? `unclosed ${stack.join(",")}` : null;
}
