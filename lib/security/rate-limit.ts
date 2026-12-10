/**
 * Rate limiters for auth. `rateLimitDurable` is the default: it stores
 * counters in Supabase so limits hold across serverless isolates.
 */

import { createAdminClient } from "@/lib/supabase/admin";

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

export type RateLimitResult =
  | { ok: true; remaining: number }
  | { ok: false; retryAfterSec: number };

/** In-memory limiter (per serverless isolate). Fallback only. */
export function rateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    return {
      ok: false,
      retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }
  return { ok: true, remaining: Math.max(0, limit - bucket.count) };
}

export type DurableRateLimitResult =
  | { ok: true }
  | { ok: false; retryAfterSec: number };

/**
 * Durable limiter backed by public.consume_auth_attempt in Supabase.
 * If the database cannot be reached, falls back to the in-memory limiter.
 */
export async function rateLimitDurable(
  key: string,
  limit: number,
  windowMs: number
): Promise<DurableRateLimitResult> {
  const windowSec = Math.max(1, Math.round(windowMs / 1000));
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase.rpc("consume_auth_attempt", {
      p_key: key,
      p_limit: limit,
      p_window_seconds: windowSec,
    });
    if (error) throw new Error(error.message);
    const row = (Array.isArray(data) ? data[0] : data) as
      | { allowed?: boolean; retry_after?: number }
      | null;
    if (!row) throw new Error("empty rate limit response");
    if (row.allowed) return { ok: true };
    return { ok: false, retryAfterSec: Math.max(1, Number(row.retry_after) || 1) };
  } catch {
    const fallback = rateLimit(key, limit, windowMs);
    return fallback.ok
      ? { ok: true }
      : { ok: false, retryAfterSec: fallback.retryAfterSec };
  }
}

/** Prefer user id; fall back to a coarse IP from request headers. */
export function clientKey(
  req: { headers: Headers },
  userId?: string | null
): string {
  if (userId) return `u:${userId}`;
  const fwd = req.headers.get("x-forwarded-for") || "";
  const ip = fwd.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "anon";
  return `ip:${ip}`;
}
