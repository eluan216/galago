/**
 * Upstream SMM panel API used for Galago growth-order fulfilment.
 * Server-only. User-facing routes must never echo vendor names or raw errors.
 * Env (new names win, legacy names are the fallback so production keeps
 * working until the SMM24H_* variables are set):
 *   SMM24H_API_KEY  (fallback OWLET_API_KEY)
 *   SMM24H_API_URL  (default https://smm24h.com/api/v2 once SMM24H_API_KEY is
 *                    set; otherwise legacy OWLET_API_URL / theowlet)
 *   SMM24H_ENABLED  (fallback OWLET_ENABLED)
 */

const DEFAULT_URL = "https://smm24h.com/api/v2";
const LEGACY_DEFAULT_URL = "https://theowlet.com/api/v2";

function envValue(name: string): string | undefined {
  const raw = process.env[name];
  if (raw == null) return undefined;
  const trimmed = raw.trim();
  return trimmed === "" ? undefined : trimmed;
}

function configuredApiKey(): string | undefined {
  return envValue("SMM24H_API_KEY") || envValue("OWLET_API_KEY");
}

function configuredApiUrl(): string {
  const smmUrl = envValue("SMM24H_API_URL");
  if (smmUrl) return smmUrl;
  if (envValue("SMM24H_API_KEY")) return DEFAULT_URL;
  return envValue("OWLET_API_URL") || LEGACY_DEFAULT_URL;
}

/**
 * True when fulfilment runs against the USD-priced smm24h.com panel.
 * Catalogue rates are then treated as USD.
 */
export function providerUsesUsdRates(): boolean {
  if (envValue("SMM24H_API_KEY")) return true;
  try {
    const host = new URL(configuredApiUrl()).hostname.toLowerCase();
    return host === "smm24h.com" || host.endsWith(".smm24h.com");
  } catch {
    return false;
  }
}

export function activeProviderId(): "smm24h" | "owlet" {
  return providerUsesUsdRates() ? "smm24h" : "owlet";
}
export const STATUS_BATCH_LIMIT = 100;

export type OwletService = {
  service: number;
  name: string;
  type?: string;
  category?: string;
  rate: string;
  min: string;
  max: string;
  refill?: boolean | string | number;
  cancel?: boolean | string | number;
  dripfeed?: boolean | string | number;
};

export type OwletOrderStatus = {
  charge?: string;
  start_count?: string;
  status?: string;
  remains?: string;
  currency?: string;
  error?: string;
};

function apiUrl() {
  const raw = configuredApiUrl();
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("Provider API URL is not a valid URL");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Provider API URL must use https");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Provider API URL host is not allowed");
  }
  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".localhost") ||
    host === "0.0.0.0" ||
    host.startsWith("127.") ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    host.startsWith("169.254.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host === "::1" ||
    host === "[::1]" ||
    host === "metadata.google.internal"
  ) {
    throw new Error("Provider API URL host is not allowed");
  }
  return parsed.toString();
}

function apiKey() {
  const key = configuredApiKey();
  if (!key) throw new Error("SMM24H_API_KEY is not set");
  return key;
}

export function isOwletEnabled() {
  const flag = envValue("SMM24H_ENABLED") ?? envValue("OWLET_ENABLED");
  return flag === "true" && Boolean(configuredApiKey());
}

/** True when offer.provider_code is a real numeric service id (not "demo"). */
export function isOwletServiceCode(code: string | null | undefined) {
  if (!code || code === "demo") return false;
  return /^\d+$/.test(String(code).trim());
}

export function flagEnabled(value: unknown): boolean {
  if (value === true || value === 1) return true;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return normalized === "1" || normalized === "true" || normalized === "yes";
  }
  return false;
}

async function owletPost(
  body: Record<string, string | number>
): Promise<unknown> {
  const res = await fetch(apiUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(
      Object.entries(body).map(([k, v]) => [k, String(v)])
    ),
    cache: "no-store",
  });
  const text = await res.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Provider non-JSON (${res.status}): ${text.slice(0, 200)}`);
  }
  if (!res.ok) {
    throw new Error(`Provider HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  return data;
}

export async function owletBalance() {
  const data = (await owletPost({
    key: apiKey(),
    action: "balance",
  })) as { balance?: string; currency?: string; error?: string };
  if (data.error) throw new Error(data.error);
  return data;
}

export async function owletServices(): Promise<OwletService[]> {
  const data = await owletPost({
    key: apiKey(),
    action: "services",
  });
  if (!Array.isArray(data)) {
    const err = data as { error?: string };
    throw new Error(err.error || "Provider services response was not a list");
  }
  return data as OwletService[];
}

export async function owletAddOrder(
  params: Record<string, string | number> & { service: number }
) {
  const data = (await owletPost({
    key: apiKey(),
    action: "add",
    ...params,
  })) as { order?: number | string; error?: string };
  if (data.error) throw new Error(data.error);
  if (data.order == null) throw new Error("Provider add returned no order id");
  return { orderId: String(data.order) };
}

export async function owletOrderStatus(
  orderId: string
): Promise<OwletOrderStatus> {
  const data = (await owletPost({
    key: apiKey(),
    action: "status",
    order: orderId,
  })) as OwletOrderStatus;
  return data;
}

export function chunkIds(ids: string[], size = STATUS_BATCH_LIMIT): string[][] {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += size) {
    chunks.push(ids.slice(i, i + size));
  }
  return chunks;
}

export async function owletOrdersStatus(
  orderIds: string[]
): Promise<Record<string, OwletOrderStatus>> {
  const unique = [...new Set(orderIds.map((id) => String(id).trim()).filter(Boolean))];
  const out: Record<string, OwletOrderStatus> = {};
  for (const chunk of chunkIds(unique)) {
    if (chunk.length === 1) {
      out[chunk[0]!] = await owletOrderStatus(chunk[0]!);
      continue;
    }
    const data = (await owletPost({
      key: apiKey(),
      action: "status",
      orders: chunk.join(","),
    })) as Record<string, OwletOrderStatus> | OwletOrderStatus;
    if (data && typeof data === "object" && "status" in data && chunk.length === 1) {
      out[chunk[0]!] = data as OwletOrderStatus;
      continue;
    }
    for (const id of chunk) {
      const row = (data as Record<string, OwletOrderStatus>)[id];
      out[id] = row || { error: "Incorrect order ID" };
    }
  }
  return out;
}

export async function owletRefill(orderId: string): Promise<{ refillId: string }> {
  const data = (await owletPost({
    key: apiKey(),
    action: "refill",
    order: orderId,
  })) as { refill?: number | string; error?: string };
  if (data.error) throw new Error(data.error);
  if (data.refill == null) throw new Error("Provider refill returned no id");
  return { refillId: String(data.refill) };
}

export async function owletRefillStatus(
  refillId: string
): Promise<{ status?: string; error?: string }> {
  return (await owletPost({
    key: apiKey(),
    action: "refill_status",
    refill: refillId,
  })) as { status?: string; error?: string };
}

export async function owletCancel(
  orderIds: string[]
): Promise<Array<{ order: string; ok: boolean; error?: string }>> {
  const unique = [...new Set(orderIds.map((id) => String(id).trim()).filter(Boolean))];
  const results: Array<{ order: string; ok: boolean; error?: string }> = [];
  for (const chunk of chunkIds(unique)) {
    const data = (await owletPost({
      key: apiKey(),
      action: "cancel",
      orders: chunk.join(","),
    })) as Array<{
      order?: number | string;
      cancel?: number | string | { error?: string };
    }>;
    if (!Array.isArray(data)) {
      throw new Error("Provider cancel response was not a list");
    }
    for (const row of data) {
      const order = String(row.order ?? "");
      if (row.cancel && typeof row.cancel === "object") {
        results.push({
          order,
          ok: false,
          error: row.cancel.error || "Cancel failed",
        });
      } else if (row.cancel != null) {
        results.push({ order, ok: true });
      } else {
        results.push({ order, ok: false, error: "Cancel failed" });
      }
    }
  }
  return results;
}

/** Map provider status string → Galago action */
export function mapOwletStatus(status: string | undefined): {
  action: "settle" | "settle_partial" | "release" | "processing" | "unknown";
  raw: string;
} {
  const s = (status || "").toLowerCase().trim();
  if (!s) return { action: "unknown", raw: status || "" };
  if (s === "partial") {
    return { action: "settle_partial", raw: status || s };
  }
  if (s === "completed" || s === "complete" || s === "success") {
    return { action: "settle", raw: status || s };
  }
  if (
    s === "canceled" ||
    s === "cancelled" ||
    s === "failed" ||
    s === "refunded" ||
    s === "error"
  ) {
    return { action: "release", raw: status || s };
  }
  if (
    s === "pending" ||
    s === "in progress" ||
    s === "processing" ||
    s === "in_progress" ||
    s === "awaiting"
  ) {
    return { action: "processing", raw: status || s };
  }
  return { action: "unknown", raw: status || s };
}

export function buildAddPayload(
  service: number,
  fields: Record<string, string | number>
): Record<string, string | number> {
  return { service, ...fields };
}
