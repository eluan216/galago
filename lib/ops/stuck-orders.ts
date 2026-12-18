import type { SupabaseClient } from "@supabase/supabase-js";

export const DEFAULT_STUCK_HELD_MINUTES = 15;
const MAX_STUCK_HELD_MINUTES = 60 * 24 * 30;
const STUCK_HELD_LIMIT = 100;

export type HeldOrderRow = {
  id?: unknown;
  user_id?: unknown;
  status?: unknown;
  created_at?: unknown;
  provider_order_id?: unknown;
  amount_kobo?: unknown;
  quantity?: unknown;
};

export type StuckHeldOrder = {
  id: string;
  user_id: string;
  created_at: string;
  age_minutes: number;
  amount_kobo: number | null;
  quantity: number | null;
};

export type StuckHeldReport = {
  ok: boolean;
  threshold_minutes: number;
  count: number;
  orders: StuckHeldOrder[];
};

type EnvLike = Record<string, string | undefined>;

export function stuckHeldThresholdMs(env: EnvLike = process.env): number {
  const parsed = Number(env.STUCK_HELD_MINUTES);
  const minutes =
    Number.isFinite(parsed) && parsed > 0
      ? Math.min(parsed, MAX_STUCK_HELD_MINUTES)
      : DEFAULT_STUCK_HELD_MINUTES;
  return minutes * 60 * 1000;
}

export function stuckHeldThresholdMinutes(env: EnvLike = process.env): number {
  return stuckHeldThresholdMs(env) / 60_000;
}

function asId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function asAmount(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function hasProviderDispatch(value: unknown): boolean {
  if (value == null) return false;
  if (typeof value === "string") return value.trim() !== "";
  return true;
}

/**
 * A marketplace order is stuck when it is still held, the provider never
 * received it, and it was created at least `thresholdMs` ago.
 */
export function selectStuckHeldOrders(
  rows: readonly HeldOrderRow[],
  nowMs: number,
  thresholdMs: number
): StuckHeldOrder[] {
  const stuck: StuckHeldOrder[] = [];
  for (const row of rows) {
    if (row.status !== "held") continue;
    if (hasProviderDispatch(row.provider_order_id)) continue;
    const id = asId(row.id);
    const userId = asId(row.user_id);
    if (!id || !userId || typeof row.created_at !== "string") continue;
    const createdMs = Date.parse(row.created_at);
    if (!Number.isFinite(createdMs)) continue;
    const ageMs = nowMs - createdMs;
    if (ageMs < thresholdMs) continue;
    stuck.push({
      id,
      user_id: userId,
      created_at: new Date(createdMs).toISOString(),
      age_minutes: Math.round((ageMs / 60_000) * 10) / 10,
      amount_kobo: asAmount(row.amount_kobo),
      quantity: asAmount(row.quantity),
    });
  }
  stuck.sort((a, b) => a.created_at.localeCompare(b.created_at));
  return stuck;
}

export async function loadStuckHeldOrders(
  admin: SupabaseClient,
  nowMs = Date.now(),
  env: EnvLike = process.env
): Promise<StuckHeldReport> {
  const thresholdMs = stuckHeldThresholdMs(env);
  const cutoff = new Date(nowMs - thresholdMs).toISOString();
  const { data, error } = await admin
    .from("orders")
    .select(
      "id, user_id, status, created_at, provider_order_id, amount_kobo, quantity"
    )
    .eq("status", "held")
    .is("provider_order_id", null)
    .lte("created_at", cutoff)
    .order("created_at", { ascending: true })
    .limit(STUCK_HELD_LIMIT);

  if (error) throw new Error(error.message);
  const orders = selectStuckHeldOrders(
    (data ?? []) as HeldOrderRow[],
    nowMs,
    thresholdMs
  );
  return {
    ok: true,
    threshold_minutes: thresholdMs / 60_000,
    count: orders.length,
    orders,
  };
}

export function emptyStuckHeldReport(env: EnvLike = process.env): StuckHeldReport {
  return {
    ok: true,
    threshold_minutes: stuckHeldThresholdMinutes(env),
    count: 0,
    orders: [],
  };
}
