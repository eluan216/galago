import { clipText } from "@/lib/telegram/money";

type TelegramApiBody = {
  ok?: boolean;
  description?: string;
  result?: { message_id?: number };
};

export function telegramMessagePayload(
  chatId: number,
  text: string,
  replyMarkup?: unknown,
  parseHtml = true
): Record<string, unknown> {
  return {
    chat_id: chatId,
    text: clipText(parseHtml ? text : telegramPlainText(text), 4096),
    ...(parseHtml ? { parse_mode: "HTML" } : {}),
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  };
}

/** Tags Telegram's HTML parser accepts. Anything else makes the whole send fail. */
const TELEGRAM_HTML_TAGS =
  /<\/?(?:b|strong|i|em|u|ins|s|strike|del|code|pre|a|span|tg-spoiler|blockquote|tg-emoji)\b[^>]*>/gi;

export function telegramPlainText(text: string): string {
  return text
    .replace(TELEGRAM_HTML_TAGS, "")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function isHtmlParseError(message: string): boolean {
  return /can(?:'|’)t parse entities/i.test(message);
}

export async function callTelegram(
  method: string,
  payload: Record<string, unknown>
): Promise<TelegramApiBody> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not configured");

  let response: Response;
  try {
    response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
    });
  } catch {
    throw new Error(`Telegram ${method} failed: network`);
  }

  let result: TelegramApiBody;
  try {
    result = (await response.json()) as TelegramApiBody;
  } catch {
    throw new Error(`Telegram ${method} failed: invalid response`);
  }
  if (!response.ok || result.ok !== true) {
    const description = result.description || String(response.status);
    throw new Error(`Telegram ${method} failed: ${description}`);
  }
  return result;
}

export async function sendTelegramMessage(
  chatId: number,
  text: string,
  replyMarkup?: unknown
): Promise<number | undefined> {
  try {
    const result = await callTelegram(
      "sendMessage",
      telegramMessagePayload(chatId, text, replyMarkup)
    );
    return result.result?.message_id;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (!isHtmlParseError(message)) throw error;
    const result = await callTelegram(
      "sendMessage",
      telegramMessagePayload(chatId, text, replyMarkup, false)
    );
    return result.result?.message_id;
  }
}

export async function editTelegramMessage(
  chatId: number,
  messageId: number,
  text: string,
  replyMarkup?: unknown
): Promise<"edited" | "unchanged" | "failed"> {
  const attempt = async (parseHtml: boolean) => {
    await callTelegram("editMessageText", {
      ...telegramMessagePayload(chatId, text, replyMarkup, parseHtml),
      message_id: messageId,
    });
  };

  try {
    await attempt(true);
    return "edited";
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/message is not modified/i.test(message)) return "unchanged";
    if (isHtmlParseError(message)) {
      try {
        await attempt(false);
        return "edited";
      } catch (retryError) {
        const retryMessage = retryError instanceof Error ? retryError.message : "";
        if (/message is not modified/i.test(retryMessage)) return "unchanged";
        console.error(`[telegram] editMessageText failed: ${retryMessage || message}`);
        return "failed";
      }
    }
    console.error(`[telegram] editMessageText failed: ${message}`);
    return "failed";
  }
}

/**
 * Update one card in place. If Telegram cannot edit that message, send a new one.
 */
export async function presentTelegramCard(
  chatId: number,
  text: string,
  replyMarkup?: unknown,
  messageId?: number
): Promise<number | undefined> {
  if (messageId && Number.isInteger(messageId) && messageId > 0) {
    const edited = await editTelegramMessage(chatId, messageId, text, replyMarkup);
    if (edited !== "failed") return messageId;
  }
  return sendTelegramMessage(chatId, text, replyMarkup);
}

export async function answerTelegramCallback(
  callbackId: string,
  text?: string
): Promise<void> {
  await callTelegram("answerCallbackQuery", {
    callback_query_id: callbackId,
    ...(text ? { text: clipText(text, 200) } : {}),
  });
}
