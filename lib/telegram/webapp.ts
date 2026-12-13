import { createHmac, timingSafeEqual } from "crypto";
import { validateTargetLink } from "@/lib/security/http";

/** initData older than this is rejected. Telegram does not refresh it in place. */
export const WEBAPP_AUTH_MAX_AGE_SEC = 24 * 60 * 60;
const AUTH_FUTURE_SKEW_SEC = 30;
const INIT_DATA_MAX_LENGTH = 8_000;

const UUID_TEXT =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type WebAppAuthFailure =
  | "missing_token"
  | "missing"
  | "malformed"
  | "bad_hash"
  | "stale"
  | "missing_user"
  | "bad_user";

export type VerifiedWebAppUser = {
  id: string;
  username: string | null;
  firstName: string | null;
};

export type VerifiedInitData = {
  ok: true;
  user: VerifiedWebAppUser;
  authDate: number;
};

export type MiniAppOrderInput = {
  offerId: string;
  quantity: number;
  targetLink: string;
  idempotencyKey: string;
};

function hexEqual(left: string, right: string): boolean {
  if (!/^[0-9a-f]{64}$/i.test(left) || !/^[0-9a-f]{64}$/i.test(right)) return false;
  const leftBytes = Buffer.from(left, "hex");
  const rightBytes = Buffer.from(right, "hex");
  return timingSafeEqual(leftBytes, rightBytes);
}

/**
 * Verify Telegram WebApp initData.
 * secret_key = HMAC_SHA256(key "WebAppData", message bot token)
 * hash = hex(HMAC_SHA256(key secret_key, message data_check_string))
 * The signed Telegram user id is the only identity this accepts.
 */
export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  nowSec = Math.floor(Date.now() / 1000)
): VerifiedInitData | { ok: false; reason: WebAppAuthFailure } {
  if (!botToken) return { ok: false, reason: "missing_token" };
  if (!initData || typeof initData !== "string") return { ok: false, reason: "missing" };
  if (initData.length > INIT_DATA_MAX_LENGTH) return { ok: false, reason: "malformed" };

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(initData);
  } catch {
    return { ok: false, reason: "malformed" };
  }

  const hash = params.get("hash");
  if (!hash) return { ok: false, reason: "bad_hash" };

  const entries = [...params.entries()].filter(([key]) => key !== "hash");
  if (!entries.length) return { ok: false, reason: "malformed" };
  entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const dataCheckString = entries.map(([key, value]) => `${key}=${value}`).join("\n");

  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const computed = createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  if (!hexEqual(computed, hash)) return { ok: false, reason: "bad_hash" };

  const authRaw = params.get("auth_date");
  if (!authRaw || !/^[0-9]{1,12}$/.test(authRaw)) return { ok: false, reason: "malformed" };
  const authDate = Number(authRaw);
  if (!Number.isSafeInteger(authDate)) return { ok: false, reason: "malformed" };
  if (authDate > nowSec + AUTH_FUTURE_SKEW_SEC) return { ok: false, reason: "stale" };
  if (nowSec - authDate > WEBAPP_AUTH_MAX_AGE_SEC) return { ok: false, reason: "stale" };

  const userRaw = params.get("user");
  if (!userRaw) return { ok: false, reason: "missing_user" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(userRaw);
  } catch {
    return { ok: false, reason: "bad_user" };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, reason: "bad_user" };
  }
  const record = parsed as { id?: unknown; username?: unknown; first_name?: unknown };
  if (typeof record.id !== "number" || !Number.isSafeInteger(record.id) || record.id <= 0) {
    return { ok: false, reason: "bad_user" };
  }
  const username =
    typeof record.username === "string"
      ? record.username.replace(/[^\w]/g, "").slice(0, 32) || null
      : null;
  const firstName =
    typeof record.first_name === "string" ? record.first_name.slice(0, 64) : null;

  return {
    ok: true,
    authDate,
    user: { id: String(record.id), username, firstName },
  };
}

export function readInitData(body: unknown): string | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const value = (body as { initData?: unknown }).initData;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > INIT_DATA_MAX_LENGTH) return null;
  return trimmed;
}

export function cleanSearchQuery(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/[%_\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

const PLATFORM_ID = /^[a-z0-9-]{1,40}$/;

export function readOptionalFilter(
  value: unknown,
  pattern: RegExp
): { ok: true; value: string | null } | { ok: false } {
  if (value == null || value === "") return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false };
  const id = value.trim().toLowerCase();
  if (!pattern.test(id)) return { ok: false };
  return { ok: true, value: id };
}

export function readPlatformFilter(value: unknown) {
  return readOptionalFilter(value, PLATFORM_ID);
}

export function readServiceFilter(value: unknown) {
  return readOptionalFilter(value, UUID_TEXT);
}

export function parseMiniAppOrder(
  body: unknown
): { ok: true; initData: string; order: MiniAppOrderInput } | { ok: false; error: string } {
  const initData = readInitData(body);
  if (!initData) return { ok: false, error: "Missing Telegram session" };
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Missing Telegram session" };
  }
  const record = body as {
    offerId?: unknown;
    quantity?: unknown;
    targetLink?: unknown;
    idempotencyKey?: unknown;
  };
  if (typeof record.offerId !== "string" || !UUID_TEXT.test(record.offerId)) {
    return { ok: false, error: "Choose a service option" };
  }
  if (typeof record.quantity !== "number" || !Number.isInteger(record.quantity)) {
    return { ok: false, error: "Enter a whole number quantity" };
  }
  if (record.quantity < 1 || record.quantity > 1_000_000_000) {
    return { ok: false, error: "Enter a whole number quantity" };
  }
  if (typeof record.idempotencyKey !== "string" || !UUID_TEXT.test(record.idempotencyKey)) {
    return { ok: false, error: "Could not place this order" };
  }
  const link = validateTargetLink(record.targetLink);
  if (!link.ok) return { ok: false, error: link.error };
  return {
    ok: true,
    initData,
    order: {
      offerId: record.offerId.toLowerCase(),
      quantity: record.quantity,
      targetLink: link.url,
      idempotencyKey: record.idempotencyKey.toLowerCase(),
    },
  };
}

export function authFailureStatus(reason: WebAppAuthFailure): number {
  switch (reason) {
    case "missing_token":
      return 503;
    case "missing":
    case "malformed":
    case "bad_hash":
    case "stale":
    case "missing_user":
    case "bad_user":
      return 401;
    default: {
      const _exhaustive: never = reason;
      return _exhaustive;
    }
  }
}
