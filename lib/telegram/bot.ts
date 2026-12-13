import { createHash, timingSafeEqual } from "crypto";
import { escapeHtml } from "@/lib/telegram/cards";

export {
  balanceMessage,
  confirmOrderMessage,
  placedOrderMessage,
  servicesMessage,
  welcomeMessage,
} from "@/lib/telegram/cards";

export {
  clipText,
  formatNairaKobo,
  formatStamp,
  formatUnitNaira,
  orderHoldKobo,
  perThousandKobo,
  plainText,
} from "@/lib/telegram/money";

/** BotFather command list. Descriptions stay short enough for one mobile line. */
export const TELEGRAM_COMMANDS = [
  { command: "start", description: "Open home menu" },
  { command: "help", description: "Help & guide" },
  { command: "balance", description: "Check wallet balance" },
  { command: "order", description: "Place an order" },
  { command: "orders", description: "Recent orders" },
  { command: "services", description: "Available services" },
  { command: "cancel", description: "Cancel current order" },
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
    (command) =>
      `/${command.command} — ${escapeHtml(command.description)}`
  );
  return [
    "<b>Galago help</b>",
    ...lines,
    "/menu — Open home menu",
    "",
    "Open Dashboard → Telegram on the Galago website to generate a one-time link code, then send /start followed by that code.",
  ].join("\n");
}

export function dashboardTelegramUrl(): string {
  return dashboardTelegramLink() || "your Galago dashboard (Telegram page)";
}

export function dashboardTelegramLink(): string | null {
  const base = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");
  if (!base.startsWith("https://") && !base.startsWith("http://")) return null;
  try {
    const url = new URL(`${base}/dashboard/telegram`);
    if (url.username || url.password) return null;
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * HTTPS URL opened by the inline button and the chat menu button.
 * Telegram rejects web_app buttons that are not https. This is the real
 * Galago site (`NEXT_PUBLIC_APP_URL`), not a separate Mini App path.
 */
export function telegramMiniAppUrl(): string | null {
  const base = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");
  if (!base.startsWith("https://")) return null;
  try {
    const url = new URL(base);
    if (url.username || url.password || url.protocol !== "https:") return null;
    return base;
  } catch {
    return null;
  }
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
  if (!/^[1-9]\d{0,9}$/.test(value)) return null;
  const quantity = Number(value);
  if (!Number.isSafeInteger(quantity) || quantity > 1_000_000_000) return null;
  return quantity;
}

export function isLinkCode(code: string): boolean {
  return LINK_CODE_PATTERN.test(code);
}

/** Accept a bare code or a pasted `/start <code>` command. */
export function extractLinkCode(input: string): string | null {
  const trimmed = input.trim();
  const match = trimmed.match(
    /^(?:\/start(?:@[A-Za-z0-9_]+)?\s+)?([A-Za-z0-9_-]{43})$/
  );
  if (!match?.[1] || !isLinkCode(match[1])) return null;
  return match[1];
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

export function informationalReply(text: string): string | null {
  const value = text.toLowerCase();
  if (/\b(hello|hi|hey)\b/.test(value)) {
    return "Hi. Send /menu for your wallet, or /help to see commands.";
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
