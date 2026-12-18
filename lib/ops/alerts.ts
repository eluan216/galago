import { logServerError } from "@/lib/security/http";
import {
  stuckHeldThresholdMinutes,
  type StuckHeldOrder,
} from "@/lib/ops/stuck-orders";

export type AlertChannelStatus = "sent" | "skipped" | "failed";

export type StuckOrderAlertResult = {
  email: AlertChannelStatus;
  telegram: AlertChannelStatus;
};

function skippedAlert(): StuckOrderAlertResult {
  return { email: "skipped", telegram: "skipped" };
}
const DEFAULT_ALERT_EMAIL = "support@galagong.com";
const DEFAULT_ALERT_FROM = "Galago <support@galagong.com>";
const ALERT_TIMEOUT_MS = 8_000;
const ALERT_ORDER_LINES = 25;

type EnvLike = Record<string, string | undefined>;

function isEmail(value: string): boolean {
  return (
    value.length <= 320 &&
    /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value)
  );
}

function alertRecipient(env: EnvLike): string | null {
  const value = (env.OPS_ALERT_EMAIL || DEFAULT_ALERT_EMAIL).trim();
  return isEmail(value) ? value : null;
}

function alertFrom(env: EnvLike): string | null {
  const value = (env.OPS_ALERT_FROM || DEFAULT_ALERT_FROM).trim();
  if (value.includes("\n") || value.includes("\r")) return null;
  const wrapped = value.match(/<([^>]+)>\s*$/);
  const email = (wrapped ? wrapped[1] : value).trim();
  return isEmail(email) ? value : null;
}

function telegramChatId(env: EnvLike): string | null {
  const value = (env.TELEGRAM_ADMIN_CHAT_ID || "").trim();
  return /^-?\d{1,20}$/.test(value) ? value : null;
}

export function stuckHeldAlertText(
  orders: readonly StuckHeldOrder[],
  thresholdMinutes: number
): string {
  const shown = orders.slice(0, ALERT_ORDER_LINES);
  const lines = shown.map((order) => {
    const amount =
      order.amount_kobo === null ? "unknown" : String(order.amount_kobo);
    const quantity =
      order.quantity === null ? "unknown" : String(order.quantity);
    return `- ${order.id} user ${order.user_id} age ${order.age_minutes}m amount_kobo ${amount} qty ${quantity} since ${order.created_at}`;
  });
  if (orders.length > shown.length) {
    lines.push(`- and ${orders.length - shown.length} more`);
  }
  const noun = orders.length === 1 ? "order is" : "orders are";
  return [
    `Galago: ${orders.length} marketplace ${noun} stuck in held.`,
    `No provider dispatch for at least ${thresholdMinutes} minutes.`,
    ...lines,
  ].join("\n");
}

async function postJson(
  fetchImpl: typeof fetch,
  url: string,
  headers: Record<string, string>,
  body: unknown
): Promise<{ ok: boolean; body: unknown }> {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(ALERT_TIMEOUT_MS),
  });
  let parsed: unknown = null;
  try {
    parsed = await response.json();
  } catch {
    parsed = null;
  }
  return { ok: response.ok, body: parsed };
}

async function sendEmail(
  fetchImpl: typeof fetch,
  env: EnvLike,
  subject: string,
  text: string
): Promise<AlertChannelStatus> {
  const apiKey = env.RESEND_API_KEY?.trim();
  if (!apiKey) return "skipped";
  const to = alertRecipient(env);
  const from = alertFrom(env);
  if (!to || !from) {
    logServerError("stuck_held_alert_email", "invalid OPS_ALERT_EMAIL or OPS_ALERT_FROM");
    return "failed";
  }
  try {
    const result = await postJson(
      fetchImpl,
      "https://api.resend.com/emails",
      { Authorization: `Bearer ${apiKey}` },
      { from, to: [to], subject, text }
    );
    if (!result.ok) {
      logServerError("stuck_held_alert_email", "Resend request failed");
      return "failed";
    }
    return "sent";
  } catch (error) {
    logServerError("stuck_held_alert_email", error);
    return "failed";
  }
}

async function sendTelegram(
  fetchImpl: typeof fetch,
  env: EnvLike,
  text: string
): Promise<AlertChannelStatus> {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = telegramChatId(env);
  if (!token || !env.TELEGRAM_ADMIN_CHAT_ID?.trim()) return "skipped";
  if (!chatId) {
    logServerError("stuck_held_alert_telegram", "invalid TELEGRAM_ADMIN_CHAT_ID");
    return "failed";
  }
  try {
    const result = await postJson(
      fetchImpl,
      `https://api.telegram.org/bot${token}/sendMessage`,
      {},
      {
        chat_id: chatId,
        text: text.slice(0, 4096),
        disable_web_page_preview: true,
      }
    );
    const accepted =
      result.ok &&
      typeof result.body === "object" &&
      result.body !== null &&
      (result.body as { ok?: boolean }).ok === true;
    if (!accepted) {
      logServerError("stuck_held_alert_telegram", "Telegram request failed");
      return "failed";
    }
    return "sent";
  } catch (error) {
    logServerError("stuck_held_alert_telegram", error);
    return "failed";
  }
}

/**
 * Email and Telegram are optional. Missing configuration skips that channel.
 * A failed send is reported and never thrown, so order sync can continue.
 */
export async function notifyStuckHeldOrders(
  orders: readonly StuckHeldOrder[],
  options?: {
    thresholdMinutes?: number;
    env?: EnvLike;
    fetchImpl?: typeof fetch;
  }
): Promise<StuckOrderAlertResult> {
  if (orders.length === 0) return skippedAlert();
  const env = options?.env ?? process.env;
  const fetchImpl = options?.fetchImpl ?? fetch;
  const thresholdMinutes =
    options?.thresholdMinutes ?? stuckHeldThresholdMinutes(env);
  const text = stuckHeldAlertText(orders, thresholdMinutes);
  const subject = `Galago: ${orders.length} order${orders.length === 1 ? "" : "s"} stuck in held`;
  const email = await sendEmail(fetchImpl, env, subject, text);
  const telegram = await sendTelegram(fetchImpl, env, text);
  return { email, telegram };
}
