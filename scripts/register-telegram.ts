import {
  TELEGRAM_COMMANDS,
  TELEGRAM_DESCRIPTION,
  TELEGRAM_SHORT_DESCRIPTION,
  botFatherCommandLines,
  isTelegramSecretToken,
} from "../lib/telegram/bot";

const token = process.env.TELEGRAM_BOT_TOKEN || "";
const secret = process.env.TELEGRAM_WEBHOOK_SECRET || "";
const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");

if (!token || !secret || !appUrl) {
  console.error(
    "Set TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, and NEXT_PUBLIC_APP_URL before registering the bot."
  );
  process.exit(1);
}

if (!isTelegramSecretToken(secret)) {
  console.error(
    "TELEGRAM_WEBHOOK_SECRET must be 1-256 characters and use only letters, digits, underscores, or hyphens."
  );
  process.exit(1);
}

const webhookUrl = `${appUrl}/api/telegram/webhook`;

async function telegram(method: string, payload: Record<string, unknown>) {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const result = (await response.json()) as { ok?: boolean; description?: string };
  if (!response.ok || result.ok !== true) {
    throw new Error(`${method} failed: ${result.description || response.status}`);
  }
}

async function main() {
  await telegram("setWebhook", {
    url: webhookUrl,
    secret_token: secret,
    allowed_updates: ["message", "callback_query"],
    drop_pending_updates: false,
  });
  await telegram("setMyCommands", {
    commands: TELEGRAM_COMMANDS.map((command) => ({
      command: command.command,
      description: command.description,
    })),
    scope: { type: "all_private_chats" },
  });
  await telegram("setMyDescription", { description: TELEGRAM_DESCRIPTION });
  await telegram("setMyShortDescription", {
    short_description: TELEGRAM_SHORT_DESCRIPTION,
  });

  const miniAppUrl = `${appUrl}/telegram-app`;
  if (miniAppUrl.startsWith("https://")) {
    await telegram("setChatMenuButton", {
      menu_button: {
        type: "web_app",
        text: "Open Galago",
        web_app: { url: miniAppUrl },
      },
    });
    console.log(`Menu button opens ${miniAppUrl}`);
  } else {
    console.warn(
      "Skipped setChatMenuButton because NEXT_PUBLIC_APP_URL is not https. Telegram Mini Apps require https."
    );
  }

  console.log(`Webhook registered at ${webhookUrl}`);
  console.log("");
  console.log("About:");
  console.log(TELEGRAM_SHORT_DESCRIPTION);
  console.log("");
  console.log("Description:");
  console.log(TELEGRAM_DESCRIPTION);
  console.log("");
  console.log("BotFather commands:");
  console.log(botFatherCommandLines());
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Telegram registration failed";
  console.error(message);
  process.exit(1);
});
