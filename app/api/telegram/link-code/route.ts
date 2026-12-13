import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { featureTelegramEnabled } from "@/lib/product-flags";
import { hashLinkCode, isLinkCode, telegramBotUsername } from "@/lib/telegram/bot";
import { logServerError } from "@/lib/security/http";
import { rateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";

async function signedInUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

function unavailable() {
  return NextResponse.json({ error: "Telegram is not available" }, { status: 404 });
}

export async function GET() {
  if (!featureTelegramEnabled()) return unavailable();

  const user = await signedInUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Reads stay on the service role. These tables are not granted to anon or authenticated.
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("telegram_accounts")
    .select("username, linked_at")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) {
    logServerError("telegram_link_status", error);
    return NextResponse.json({ error: "Could not load Telegram status" }, { status: 500 });
  }

  return NextResponse.json({
    linked: Boolean(data),
    username: data?.username ?? null,
    linked_at: data?.linked_at ?? null,
    bot_username: telegramBotUsername(),
  });
}

export async function POST() {
  if (!featureTelegramEnabled()) return unavailable();

  const user = await signedInUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const limit = rateLimit(`telegram_link:${user.id}`, 5, 10 * 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Too many link codes. Wait a few minutes and try again." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
    );
  }

  const code = randomBytes(32).toString("base64url");
  if (!isLinkCode(code)) {
    return NextResponse.json({ error: "Could not create link code" }, { status: 500 });
  }

  const admin = createAdminClient();
  const { error: revokeError } = await admin
    .from("telegram_link_tokens")
    .delete()
    .eq("user_id", user.id);
  if (revokeError) {
    logServerError("telegram_link_revoke", revokeError);
    return NextResponse.json({ error: "Could not create link code" }, { status: 500 });
  }
  const { error } = await admin.from("telegram_link_tokens").insert({
    token_hash: hashLinkCode(code),
    user_id: user.id,
    expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  });
  if (error) {
    logServerError("telegram_link_code", error);
    return NextResponse.json({ error: "Could not create link code" }, { status: 500 });
  }

  return NextResponse.json({
    code,
    expires_in_seconds: 600,
    bot_username: telegramBotUsername(),
  });
}
