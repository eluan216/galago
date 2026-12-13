import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { featureTelegramEnabled } from "@/lib/product-flags";
import { logServerError } from "@/lib/security/http";
import { clientKey, rateLimit } from "@/lib/security/rate-limit";
import { dashboardTelegramLink, telegramBotUsername } from "@/lib/telegram/bot";
import {
  authFailureStatus,
  verifyTelegramInitData,
  type VerifiedWebAppUser,
} from "@/lib/telegram/webapp";

type Admin = ReturnType<typeof createAdminClient>;

export type WebAppContext =
  | {
      ok: true;
      admin: Admin;
      user: VerifiedWebAppUser;
      account: { user_id: string; username: string | null } | null;
    }
  | { ok: false; response: NextResponse };

export async function readJsonBody(request: NextRequest): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function webAppJson(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function webAppPublicLinks() {
  return {
    dashboard_url: dashboardTelegramLink(),
    bot_username: telegramBotUsername(),
  };
}

export async function authorizeWebApp(
  request: { headers: Headers },
  initData: string | null
): Promise<WebAppContext> {
  if (!featureTelegramEnabled()) {
    return { ok: false, response: webAppJson({ error: "Telegram is not available" }, 404) };
  }
  if (!initData) {
    return { ok: false, response: webAppJson({ error: "Missing Telegram session" }, 401) };
  }

  const ipLimit = rateLimit(`telegram-webapp:${clientKey(request)}`, 60, 60_000);
  if (!ipLimit.ok) {
    return {
      ok: false,
      response: webAppJson(
        { error: "Slow down a moment, then try again." },
        429
      ),
    };
  }

  const verified = verifyTelegramInitData(initData, process.env.TELEGRAM_BOT_TOKEN || "");
  if (!verified.ok) {
    const status = authFailureStatus(verified.reason);
    const error =
      verified.reason === "missing_token"
        ? "Telegram bot is not configured"
        : verified.reason === "stale"
          ? "Open Galago again from Telegram to refresh your session."
          : "Telegram session could not be verified";
    return { ok: false, response: webAppJson({ error, code: verified.reason }, status) };
  }

  const userLimit = rateLimit(`telegram-webapp-user:${verified.user.id}`, 40, 60_000);
  if (!userLimit.ok) {
    return {
      ok: false,
      response: webAppJson({ error: "Slow down a moment, then try again." }, 429),
    };
  }

  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("telegram_accounts")
      .select("user_id, username")
      .eq("telegram_user_id", verified.user.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return {
      ok: true,
      admin,
      user: verified.user,
      account: data
        ? { user_id: String(data.user_id), username: data.username ?? null }
        : null,
    };
  } catch (error) {
    logServerError("telegram_webapp_auth", error);
    return {
      ok: false,
      response: webAppJson({ error: "Could not load your Galago account" }, 500),
    };
  }
}
