import { createHash, timingSafeEqual } from "crypto";

/** BotFather command list. Descriptions stay within Telegram's 1–256 character limit. */
export const TELEGRAM_COMMANDS = [
  { command: "start", description: "Link your account or see how to begin" },
  { command: "help", description: "Show what this bot can do" },
  { command: "balance", description: "Check your Naira wallet balance" },
  { command: "order", description: "Place a marketplace order" },
  { command: "orders", description: "See your recent marketplace orders" },
  { command: "services", description: "See which Galago services you can use" },
  { command: "cancel", description: "Cancel the order you are placing" },
] as const;

/** Profile short description (About). Telegram allows 120 characters. */
export const TELEGRAM_SHORT_DESCRIPTION =
  "Check your Galago Naira wallet and place marketplace orders in Telegram.";

/** Profile description. Telegram allows 512 characters. */
export const TELEGRAM_DESCRIPTION =
  "Galago on Telegram. Link this bot from your Galago dashboard with a one-time code, then check your Naira wallet balance and place marketplace orders in a private chat.\n\nAirtime, data, and bill payments stay on the Galago website. This bot will never ask for your password or card details.";

const LINK_CODE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const SECRET_TOKEN_PATTERN = /^[A-Za-z0-9_-]{1,256}$/;
const BOT_USERNAME_PATTERN = /^[A-Za-z0-9_]{5,32}$/;

export function botFatherCommandLines(): string {
  return TELEGRAM_COMMANDS.map(
    (command) => `${command.command} - ${command.description}`
  ).join("\n");
}

export function helpMessage(): string {
  const lines = TELEGRAM_COMMANDS.map(
    (command) => `/${command.command} — ${command.description}`
  );
  return [
    "Galago bot commands:",
    ...lines,
    "",
    "Open Dashboard → Telegram on the Galago website to generate a one-time link code, then send /start followed by that code.",
  ].join("\n");
}

export function servicesMessage(): string {
  return [
    "On Telegram, Galago can show your Naira wallet balance and place marketplace orders (/order).",
    "",
    "Airtime, data, and bill payments are completed on the Galago website. eSIM plans appear there when that service is available.",
  ].join("\n");
}

export function dashboardTelegramUrl(): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");
  if (!base) return "your Galago dashboard (Telegram page)";
  return `${base}/dashboard/telegram`;
}

export function welcomeMessage(linked: boolean): string {
  if (linked) {
    return "You're connected to Galago. /balance checks your Naira wallet and /order places a marketplace order. Send /help to see every command.";
  }
  return [
    "Welcome to Galago. I can show your Naira wallet balance and help you place marketplace orders.",
    "",
    `To connect your account, sign in at ${dashboardTelegramUrl()} and generate a one-time code. Then send /start followed by that code, or tap the link on that page.`,
  ].join("\n");
}

export function parseCommand(
  text: string
): { name: string; argument: string } | null {
  const match = text
    .trim()
    .match(/^\/([a-z0-9_]+)(?:@[a-z0-9_]+)?(?:\s+([\s\S]+))?$/i);
  if (!match?.[1]) return null;
  return {
    name: match[1].toLowerCase(),
    argument: (match[2] || "").trim(),
  };
}

export function parseQuantity(text: string): number | null {
  const value = text.trim();
  if (!/^[1-9]\d{0,8}$/.test(value)) return null;
  const quantity = Number(value);
  return Number.isSafeInteger(quantity) ? quantity : null;
}

export function isLinkCode(code: string): boolean {
  return LINK_CODE_PATTERN.test(code);
}

export function hashLinkCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

export function isTelegramSecretToken(secret: string): boolean {
  return SECRET_TOKEN_PATTERN.test(secret);
}

export function webhookSecretsMatch(
  received: string | null,
  expected: string
): boolean {
  if (!received || !isTelegramSecretToken(expected) || !isTelegramSecretToken(received)) {
    return false;
  }
  const receivedBytes = Buffer.from(received);
  const expectedBytes = Buffer.from(expected);
  if (receivedBytes.length !== expectedBytes.length) return false;
  return timingSafeEqual(receivedBytes, expectedBytes);
}

export function telegramBotUsername(): string | null {
  const value = (process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || "")
    .trim()
    .replace(/^@/, "");
  return BOT_USERNAME_PATTERN.test(value) ? value : null;
}

export function telegramDeepLink(code: string): string | null {
  const username = telegramBotUsername();
  if (!username || !isLinkCode(code)) return null;
  return `https://t.me/${username}?start=${code}`;
}

/** Whole-kobo amounts. Always show kobo so ₦0.50 is not rounded to ₦0 or ₦1. */
export function formatNairaKobo(kobo: number): string {
  const amount = Number.isFinite(kobo) ? kobo : 0;
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount / 100);
}

/** Per-unit rates can be fractional kobo (numeric(14,4)). */
export function formatUnitNaira(rateKobo: number | string): string {
  const rate = Number(rateKobo);
  if (!Number.isFinite(rate)) return "—";
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  }).format(rate / 100);
}

/**
 * Same hold as hold_order(): ceil(rate_kobo * quantity), and at least 1 kobo.
 * rate_kobo is numeric(14,4), so this scales to 1/10000 kobo before multiplying
 * and does not use binary floating point.
 */
export function orderHoldKobo(
  rateKobo: number | string | null | undefined,
  quantity: number
): number | null {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1_000_000_000) {
    return null;
  }
  const units = koboToTenThousandths(rateKobo);
  if (units == null) return null;
  const product = units * quantity;
  if (!Number.isSafeInteger(product)) return null;
  return Math.max(1, Math.ceil(product / 10_000));
}

function koboToTenThousandths(
  rateKobo: number | string | null | undefined
): number | null {
  if (rateKobo == null) return null;
  const text = String(rateKobo).trim();
  const match = text.match(/^(\d{1,10})(?:\.(\d{1,8}))?$/);
  if (!match?.[1]) return null;
  const fraction = match[2] || "";
  const firstFour = fraction.padEnd(4, "0").slice(0, 4);
  let units = Number(match[1]) * 10_000 + Number(firstFour || "0");
  const remainder = fraction.slice(4);
  if (remainder && remainder[0]! >= "5") units += 1;
  if (!Number.isSafeInteger(units) || units <= 0) return null;
  return units;
}

export function clipText(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  if (max <= 1) return chars.slice(0, max).join("");
  return `${chars.slice(0, max - 1).join("")}…`;
}

export function plainText(value: string, max = 300): string {
  const cleaned = value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return clipText(cleaned, max);
}

export function balanceMessage(kobo: number): string {
  return `Available wallet balance: ${formatNairaKobo(kobo)}.`;
}

export function confirmOrderMessage(input: {
  name: string;
  quantity: number;
  target: string;
  totalKobo: number;
}): string {
  return [
    "Review your order:",
    input.name,
    `Quantity: ${input.quantity}`,
    `Target: ${input.target}`,
    `Total held: ${formatNairaKobo(input.totalKobo)}`,
    "",
    "Confirm to place the order. Funds stay on hold until delivery. The total is rounded up to the next kobo.",
  ].join("\n");
}

export function placedOrderMessage(input: {
  orderId: string;
  amountKobo: number;
  sentToProvider: boolean;
}): string {
  const id = plainText(input.orderId, 8);
  const amount = formatNairaKobo(input.amountKobo);
  const lead = input.sentToProvider
    ? "Order placed and sent for delivery."
    : "Order placed. Funds are held until delivery.";
  return `${lead}\nOrder ID: ${id}\nAmount held: ${amount}\n\nTrack it with /orders or in your Galago dashboard.`;
}

export function informationalReply(text: string): string | null {
  const value = text.toLowerCase();
  if (/\b(hello|hi|hey)\b/.test(value)) {
    return "Hi. I can show your Galago wallet balance and place marketplace orders. Send /help to see commands.";
  }
  if (value.includes("balance") || value.includes("wallet")) {
    return "Your Galago wallet is in Naira. Link your account, then send /balance.";
  }
  if (value.includes("fund") || value.includes("deposit") || value.includes("payment")) {
    return "Fund your wallet from the Galago dashboard with the payment methods on your account.";
  }
  if (value.includes("airtime") || value.includes("data") || value.includes("bill")) {
    return "Airtime, data, and bill payments are completed on the Galago website.";
  }
  if (value.includes("esim") || value.includes("e-sim") || value.includes("travel")) {
    return "eSIM plans are browsed on the Galago website when that service is available.";
  }
  if (value.includes("order") || value.includes("track") || value.includes("status")) {
    return "Send /orders for recent marketplace orders, or /order to place one.";
  }
  if (value.includes("refund") || value.includes("failed")) {
    return "Refunds follow the service and the provider result. Check the order in Galago before trying the purchase again.";
  }
  return null;
}
