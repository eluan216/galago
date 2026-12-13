import { clipText } from "@/lib/telegram/money";

type TelegramApiBody = {
  ok?: boolean;
  description?: string;
  result?: { message_id?: number };
};

export function telegramMessagePayload(
  chatId: number,
  text: string,
  replyMarkup?: unknown
): Record<string, unknown> {
  return {
    chat_id: chatId,
    text: clipText(text, 4096),
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  };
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
  const result = await callTelegram(
    "sendMessage",
    telegramMessagePayload(chatId, text, replyMarkup)
  );
  return result.result?.message_id;
}

export async function editTelegramMessage(
  chatId: number,
  messageId: number,
  text: string,
  replyMarkup?: unknown
): Promise<"edited" | "unchanged" | "failed"> {
  try {
    await callTelegram("editMessageText", {
      ...telegramMessagePayload(chatId, text, replyMarkup),
      message_id: messageId,
    });
    return "edited";
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/message is not modified/i.test(message)) return "unchanged";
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
