import { NextRequest } from "next/server";
import { extractLinkCode, hashLinkCode } from "@/lib/telegram/bot";
import { logServerError } from "@/lib/security/http";
import { rateLimit } from "@/lib/security/rate-limit";
import { readInitData } from "@/lib/telegram/webapp";
import {
  authorizeWebApp,
  readJsonBody,
  webAppJson,
  webAppPublicLinks,
} from "@/lib/telegram/webapp-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const body = await readJsonBody(request);
  const initData = readInitData(body);
  const code =
    body && typeof body === "object"
      ? extractLinkCode(typeof (body as { code?: unknown }).code === "string" ? (body as { code: string }).code : "")
      : null;
  if (!code) {
    return webAppJson({ error: "Enter the one-time code from your Galago dashboard." }, 400);
  }

  const auth = await authorizeWebApp(request, initData);
  if (!auth.ok) return auth.response;

  const limit = rateLimit(`telegram-webapp-link:${auth.user.id}`, 5, 10 * 60_000);
  if (!limit.ok) {
    return webAppJson({ error: "Too many link attempts. Wait a few minutes and try again." }, 429);
  }

  if (auth.account) {
    return webAppJson({
      ok: true,
      linked: true,
      already: true,
      ...webAppPublicLinks(),
    });
  }

  try {
    const { data, error } = await auth.admin.rpc("link_telegram_account", {
      p_token_hash: hashLinkCode(code),
      p_telegram_user_id: auth.user.id,
      p_chat_id: auth.user.id,
      p_username: auth.user.username,
    });
    if (error) throw new Error(error.message);
    const result = (data || {}) as { ok?: boolean; code?: string };
    if (result.ok) {
      return webAppJson({ ok: true, linked: true, ...webAppPublicLinks() });
    }
    if (result.code === "telegram_already_linked") {
      return webAppJson(
        { error: "This Telegram account is already linked to another Galago account.", code: result.code },
        409
      );
    }
    return webAppJson(
      { error: "That code is invalid, expired, or already used.", code: result.code || "invalid_or_expired" },
      400
    );
  } catch (error) {
    logServerError("telegram_webapp_link", error);
    return webAppJson({ error: "Could not link your Galago account" }, 500);
  }
}
