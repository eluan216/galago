import { logServerError } from "@/lib/security/http";
import {
  stuckHeldThresholdMinutes,
  type StuckHeldOrder,
} from "@/lib/ops/stuck-orders";
import { escapeHtml, renderEmailLayout } from "@/lib/email/layout";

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

function naira(amountKobo: number | null): string {
  if (amountKobo === null) return "Unknown";
  return `₦${(amountKobo / 100).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function age(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Branded HTML version of the stuck-order alert (internal ops email). */
export function stuckHeldAlertHtml(
  orders: readonly StuckHeldOrder[],
  thresholdMinutes: number
): string {
  const shown = orders.slice(0, ALERT_ORDER_LINES);
  const noun = orders.length === 1 ? "order is" : "orders are";
  const more = orders.length - shown.length;
  return renderEmailLayout({
    title: "Stuck orders alert",
    preheader: `${orders.length} marketplace ${noun} stuck in held.`,
    heading: `${orders.length} marketplace ${noun} stuck in held`,
    paragraphs: [
      `These orders have had no dispatch for at least <strong style="color:#111827;">${escapeHtml(thresholdMinutes)} minutes</strong>. Review them in the admin dashboard.`,
    ],
    details: [
      { label: "Stuck orders", value: String(orders.length) },
      { label: "Threshold", value: `${thresholdMinutes} minutes` },
    ],
    table: {
      columns: ["Order", "Age", "Amount", "Qty"],
      rows: shown.map((o) => [
        o.id,
        age(o.age_minutes),
        naira(o.amount_kobo),
        o.quantity === null ? "Unknown" : String(o.quantity),
      ]),
      note: more > 0 ? `and ${more} more` : undefined,
    },
    button: {
      label: "Open admin dashboard",
      href: "https://galagong.com/admin",
      showFallback: false,
    },
    footnotes: ["Automated operations alert from Galago."],
  });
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
  text: string,
  html: string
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
      { from, to: [to], subject, text, html }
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
  const html = stuckHeldAlertHtml(orders, thresholdMinutes);
  const email = await sendEmail(fetchImpl, env, subject, text, html);
  const telegram = await sendTelegram(fetchImpl, env, text);
  return { email, telegram };
}
