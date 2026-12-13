import { clipText } from "@/lib/telegram/bot";

export function telegramMessagePayload(
  chatId: number,
  text: string,
  replyMarkup?: unknown
): Record<string, unknown> {
  return {
    chat_id: chatId,
    text: clipText(text, 4096),
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  };
}

export async function callTelegram(
  method: string,
  payload: Record<string, unknown>
): Promise<void> {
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

  let result: { ok?: boolean; description?: string };
  try {
    result = (await response.json()) as { ok?: boolean; description?: string };
  } catch {
    throw new Error(`Telegram ${method} failed: invalid response`);
  }
  if (!response.ok || result.ok !== true) {
    const description = result.description || String(response.status);
    throw new Error(`Telegram ${method} failed: ${description}`);
  }
}

export async function sendTelegramMessage(
  chatId: number,
  text: string,
  replyMarkup?: unknown
): Promise<void> {
  await callTelegram(
    "sendMessage",
    telegramMessagePayload(chatId, text, replyMarkup)
  );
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
