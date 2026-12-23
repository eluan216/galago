import crypto from "crypto";

/**
 * TextVerified API v2 client for US non-VoIP SMS/voice number verifications.
 *
 * Official OpenAPI v2 spec: https://backend.textverified.com/swagger/v2/swagger.json
 * Default base URL: https://www.textverified.com
 *
 * Modes:
 * - Live mode: TEXTVERIFIED_MOCK_MODE=false AND both TEXTVERIFIED_API_KEY and
 *   TEXTVERIFIED_API_USERNAME are set.
 * - Remote mock mode: TEXTVERIFIED_MOCK_MODE !== "false" AND both live credentials
 *   are set (uses TextVerified's free test_* services when requested).
 * - Local mock fallback: when credentials are unset (default in dev / preview),
 *   exercises the full verification lifecycle locally without external API calls.
 */

export const DEFAULT_TEXTVERIFIED_API_URL = "https://www.textverified.com";
export const AUTH_REFRESH_MARGIN_MS = 60_000;
export const DEFAULT_LOCAL_MOCK_OTP_DELAY_MS = 5_000;
export const DEFAULT_LOCAL_MOCK_TTL_MS = 10 * 60_000;

export type NumberType = "mobile" | "voip" | "landline";
export type ReservationType = "renewable" | "nonrenewable" | "verification";
export type ReservationCapability = "sms" | "voice" | "smsAndVoiceCombo";
export type Refundability = "default" | "neverRefundable";

export type ReservationState =
  | "verificationPending"
  | "verificationCompleted"
  | "verificationCanceled"
  | "verificationTimedOut"
  | "verificationReported"
  | "verificationRefunded"
  | "verificationReused"
  | "verificationReactivated"
  | "renewableActive"
  | "renewableOverdue"
  | "renewableExpired"
  | "renewableRefunded"
  | "nonrenewableActive"
  | "nonrenewableExpired"
  | "nonrenewableRefunded";

export interface TextVerifiedService {
  serviceName: string;
  description?: string | null;
  refundability?: Refundability;
  capability: ReservationCapability;
  /** Convenience label for UI (defaults to formatted serviceName). */
  label?: string;
  /** Populated in local mock catalog or enriched price lookups. */
  priceUsd?: number;
}

export interface PricingSnapshot {
  serviceName: string;
  price: number;
}

export interface TextVerifiedLink {
  method: string | null;
  href: string | null;
}

export interface VerificationAction {
  canCancel?: boolean;
  canReport?: boolean;
  canReactivate?: boolean;
  canReuse?: boolean;
  link?: TextVerifiedLink;
}

export interface VerificationExpanded {
  id: string;
  number: string;
  serviceName: string;
  state: ReservationState;
  totalCost: number;
  createdAt: string;
  endsAt: string;
  sms?: TextVerifiedLink;
  calls?: TextVerifiedLink;
  cancel?: { canCancel: boolean; link?: TextVerifiedLink };
  report?: { canReport: boolean; link?: TextVerifiedLink };
  reactivate?: VerificationAction;
  reuse?: VerificationAction;
  sale?: TextVerifiedLink;
}

export interface TextVerifiedSms {
  id: string;
  from: string | null;
  to: string;
  createdAt: string;
  smsContent: string | null;
  parsedCode: string | null;
  encrypted: boolean;
}

export interface TextVerifiedAccount {
  username: string;
  currentBalance: number;
}

export interface SmsWebhookData {
  from: string | null;
  to: string;
  createdAt: string;
  smsContent: string | null;
  parsedCode: string | null;
  encrypted: boolean;
  reservationId: string | null;
}

export interface TextVerifiedWebhookEnvelope<T = Record<string, unknown>> {
  id: string;
  event: string;
  attempt: number;
  idempotencyKey: string;
  occurredAt: string;
  data: T;
}

export class TextVerifiedError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status = 502, code?: string) {
    super(message);
    this.name = "TextVerifiedError";
    this.status = status;
    this.code = code;
  }
}

type Env = Record<string, string | undefined>;

export interface TextVerifiedClientOptions {
  env?: Env;
  fetchImpl?: typeof fetch;
  now?: () => number;
  /** Override OTP arrival delay in local mock mode (useful for tests). */
  mockOtpDelayMs?: number;
}

export function getTextVerifiedBaseUrl(env: Env = process.env): string {
  const raw = (env.TEXTVERIFIED_API_URL || DEFAULT_TEXTVERIFIED_API_URL).trim();
  return raw.replace(/\/+$/, "");
}

export function hasTextVerifiedCredentials(env: Env = process.env): boolean {
  return Boolean(
    env.TEXTVERIFIED_API_KEY?.trim() && env.TEXTVERIFIED_API_USERNAME?.trim()
  );
}

/**
 * Mock mode defaults to true unless TEXTVERIFIED_MOCK_MODE is explicitly "false"
 * AND both TEXTVERIFIED_API_KEY and TEXTVERIFIED_API_USERNAME are configured.
 */
export function isTextVerifiedMockMode(env: Env = process.env): boolean {
  const flag = (env.TEXTVERIFIED_MOCK_MODE || "").trim().toLowerCase();
  if (flag === "true") return true;
  if (!hasTextVerifiedCredentials(env)) return true;
  return flag !== "false";
}

export function isLocalMockFallback(env: Env = process.env): boolean {
  return isTextVerifiedMockMode(env) && !hasTextVerifiedCredentials(env);
}

/**
 * Determines whether a verification wallet hold should be refunded upon transition
 * to a non-completed terminal state.
 * - "failed" (provider failed before issuing a number) always refunds.
 * - "cancelled" | "reported" | "expired" refunds unless neverRefundable is true.
 */
export function shouldRefundVerification(input: {
  neverRefundable: boolean;
  reason: "cancelled" | "reported" | "expired" | "failed";
}): boolean {
  if (input.reason === "failed") return true;
  return !input.neverRefundable;
}

/** Extract a 4-8 digit OTP code from SMS text when parsedCode is absent. */
export function extractOtpCode(
  parsedCode?: string | null,
  smsContent?: string | null
): string | null {
  if (parsedCode && parsedCode.trim()) return parsedCode.trim();
  if (!smsContent) return null;
  const match = smsContent.match(/\b(\d{4,8})\b/);
  return match?.[1] ?? null;
}

// ---------------------------------------------------------------------------
// Auth token cache (POST /api/pub/v2/auth)
// ---------------------------------------------------------------------------

interface CachedToken {
  token: string;
  expiresAtMs: number;
  cacheKey: string;
}

let cachedAuth: CachedToken | null = null;
let inflightAuth: Promise<string> | null = null;

export function clearAuthTokenCache(): void {
  cachedAuth = null;
  inflightAuth = null;
}

export async function getBearerToken(
  options: TextVerifiedClientOptions = {}
): Promise<string> {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? fetch;
  const nowFn = options.now ?? Date.now;

  const apiKey = env.TEXTVERIFIED_API_KEY?.trim();
  const apiUsername = env.TEXTVERIFIED_API_USERNAME?.trim();
  if (!apiKey || !apiUsername) {
    throw new TextVerifiedError(
      "TextVerified API credentials are not configured.",
      503,
      "missing_credentials"
    );
  }

  const baseUrl = getTextVerifiedBaseUrl(env);
  const cacheKey = `${baseUrl}|${apiUsername}|${apiKey.slice(-6)}`;
  const now = nowFn();

  if (
    cachedAuth &&
    cachedAuth.cacheKey === cacheKey &&
    cachedAuth.expiresAtMs - AUTH_REFRESH_MARGIN_MS > now
  ) {
    return cachedAuth.token;
  }

  if (inflightAuth) return inflightAuth;

  inflightAuth = (async () => {
    const res = await fetchImpl(`${baseUrl}/api/pub/v2/auth`, {
      method: "POST",
      headers: {
        "X-API-USERNAME": apiUsername,
        "X-API-KEY": apiKey,
        Accept: "application/json",
      },
      cache: "no-store",
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new TextVerifiedError(
        `TextVerified auth failed (${res.status})${text ? `: ${text.slice(0, 160)}` : ""}`,
        res.status === 401 ? 401 : 502,
        "auth_failed"
      );
    }

    const data = (await res.json()) as {
      token?: string;
      expiresIn?: number;
      expiresAt?: string;
    };

    if (!data.token) {
      throw new TextVerifiedError(
        "TextVerified auth returned no bearer token.",
        502,
        "invalid_auth_response"
      );
    }

    const parsedExpiresAt = data.expiresAt ? Date.parse(data.expiresAt) : NaN;
    const expiresAtMs = Number.isFinite(parsedExpiresAt)
      ? parsedExpiresAt
      : now + Math.max(60, Number(data.expiresIn || 900)) * 1000;

    cachedAuth = { token: data.token, expiresAtMs, cacheKey };
    return data.token;
  })();

  try {
    return await inflightAuth;
  } finally {
    inflightAuth = null;
  }
}

async function tvFetch<T>(
  path: string,
  init: RequestInit & { idempotencyKey?: string } = {},
  options: TextVerifiedClientOptions = {}
): Promise<{ status: number; headers: Headers; data: T | null }> {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? fetch;
  const baseUrl = getTextVerifiedBaseUrl(env);
  const token = await getBearerToken(options);

  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (init.idempotencyKey) {
    headers.set("Idempotency-Key", init.idempotencyKey);
  }

  const res = await fetchImpl(`${baseUrl}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (res.status === 204) {
    return { status: 204, headers: res.headers, data: null };
  }

  const rawText = await res.text().catch(() => "");
  let parsed: unknown = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const errObj =
      parsed && typeof parsed === "object"
        ? (parsed as Record<string, unknown>)
        : null;
    const message =
      (typeof errObj?.message === "string" && errObj.message) ||
      (typeof errObj?.title === "string" && errObj.title) ||
      (typeof errObj?.error === "string" && errObj.error) ||
      (rawText ? rawText.slice(0, 200) : `TextVerified request failed (${res.status})`);
    throw new TextVerifiedError(message, res.status);
  }

  return { status: res.status, headers: res.headers, data: parsed as T };
}

// ---------------------------------------------------------------------------
// Local mock fallback (when live credentials are not configured)
// ---------------------------------------------------------------------------

interface LocalMockService extends TextVerifiedService {
  label: string;
  priceUsd: number;
  refundability: Refundability;
}

export const LOCAL_MOCK_SERVICES: readonly LocalMockService[] = [
  {
    serviceName: "instagram",
    label: "Instagram",
    description: "US non-VoIP mobile number for Instagram SMS verification",
    capability: "sms",
    refundability: "default",
    priceUsd: 0.5,
  },
  {
    serviceName: "whatsapp",
    label: "WhatsApp",
    description: "US non-VoIP mobile number for WhatsApp SMS verification",
    capability: "sms",
    refundability: "default",
    priceUsd: 1.5,
  },
  {
    serviceName: "telegram",
    label: "Telegram",
    description: "US non-VoIP mobile number for Telegram SMS verification",
    capability: "sms",
    refundability: "default",
    priceUsd: 0.75,
  },
  {
    serviceName: "google",
    label: "Google / Gmail",
    description: "US non-VoIP mobile number for Google / YouTube verification",
    capability: "sms",
    refundability: "default",
    priceUsd: 0.75,
  },
  {
    serviceName: "discord",
    label: "Discord",
    description: "US non-VoIP mobile number for Discord SMS verification",
    capability: "sms",
    refundability: "default",
    priceUsd: 0.5,
  },
  {
    serviceName: "twitter",
    label: "X (Twitter)",
    description: "US non-VoIP mobile number for X / Twitter verification",
    capability: "sms",
    refundability: "default",
    priceUsd: 0.6,
  },
  {
    serviceName: "tiktok",
    label: "TikTok",
    description: "US non-VoIP mobile number for TikTok SMS verification",
    capability: "sms",
    refundability: "default",
    priceUsd: 0.5,
  },
  {
    serviceName: "openai",
    label: "OpenAI / ChatGPT",
    description: "US non-VoIP mobile number for OpenAI SMS verification",
    capability: "sms",
    refundability: "default",
    priceUsd: 0.85,
  },
  {
    serviceName: "apple",
    label: "Apple",
    description: "US non-VoIP mobile number for Apple ID verification",
    capability: "sms",
    refundability: "default",
    priceUsd: 1.0,
  },
  {
    serviceName: "paypal",
    label: "PayPal",
    description: "US non-VoIP mobile number for PayPal SMS verification",
    capability: "sms",
    refundability: "default",
    priceUsd: 1.25,
  },
  {
    serviceName: "uber",
    label: "Uber",
    description: "US non-VoIP mobile number for Uber SMS verification",
    capability: "sms",
    refundability: "default",
    priceUsd: 0.75,
  },
  {
    serviceName: "amazon",
    label: "Amazon",
    description: "US non-VoIP mobile number for Amazon SMS verification",
    capability: "sms",
    refundability: "default",
    priceUsd: 0.6,
  },
  {
    serviceName: "microsoft",
    label: "Microsoft",
    description: "US non-VoIP mobile number for Microsoft / Azure verification",
    capability: "sms",
    refundability: "default",
    priceUsd: 0.5,
  },
  {
    serviceName: "cashapp",
    label: "Cash App",
    description: "US non-VoIP mobile number for Cash App SMS verification",
    capability: "sms",
    refundability: "neverRefundable",
    priceUsd: 1.75,
  },
  {
    serviceName: "test_sms",
    label: "Test SMS (Mock)",
    description: "Free mock service for testing instant US SMS delivery",
    capability: "sms",
    refundability: "default",
    priceUsd: 0.25,
  },
  {
    serviceName: "test_never_refundable",
    label: "Test Non-Refundable (Mock)",
    description: "Mock service flagged neverRefundable to test refund rules",
    capability: "sms",
    refundability: "neverRefundable",
    priceUsd: 0.5,
  },
];

interface LocalMockRecord {
  id: string;
  idempotencyKey: string;
  serviceName: string;
  number: string;
  totalCost: number;
  state: ReservationState;
  createdAtMs: number;
  endsAtMs: number;
  otpReadyAtMs: number;
  otpCode: string;
  smsDelivered: boolean;
}

const localMockById = new Map<string, LocalMockRecord>();
const localMockByIdempotency = new Map<string, string>();

export function clearLocalMockStore(): void {
  localMockById.clear();
  localMockByIdempotency.clear();
}

function deterministicDigits(seed: string, length: number): string {
  const hash = crypto.createHash("sha256").update(seed).digest();
  let out = "";
  for (let i = 0; i < length; i++) {
    out += String(hash[i % hash.length]! % 10);
  }
  return out;
}

function formatMockUsNumber(seed: string): string {
  const areaCodes = ["212", "310", "415", "512", "646", "718", "917"];
  const hash = crypto.createHash("sha256").update(seed).digest();
  const area = areaCodes[hash[0]! % areaCodes.length]!;
  const prefix = String(200 + (hash[1]! % 700));
  const line = deterministicDigits(seed + ":line", 4);
  return `+1${area}${prefix}${line}`;
}

function findMockService(serviceName: string): LocalMockService | undefined {
  const needle = serviceName.trim().toLowerCase();
  return LOCAL_MOCK_SERVICES.find(
    (s) => s.serviceName.toLowerCase() === needle
  );
}

function materializeLocalMock(
  rec: LocalMockRecord,
  nowMs: number
): VerificationExpanded {
  if (rec.state === "verificationPending") {
    if (nowMs >= rec.endsAtMs) {
      rec.state = "verificationTimedOut";
    } else if (nowMs >= rec.otpReadyAtMs) {
      rec.state = "verificationCompleted";
      rec.smsDelivered = true;
    }
  }
  const canAct = rec.state === "verificationPending";
  return {
    id: rec.id,
    number: rec.number,
    serviceName: rec.serviceName,
    state: rec.state,
    totalCost: rec.totalCost,
    createdAt: new Date(rec.createdAtMs).toISOString(),
    endsAt: new Date(rec.endsAtMs).toISOString(),
    cancel: { canCancel: canAct },
    report: { canReport: canAct },
  };
}

/**
 * Reconstructs a deterministic mock state for serverless cold starts where
 * localMockById was cleared between POST and GET requests.
 */
function reconstructStatelessMock(
  id: string,
  nowMs: number,
  otpDelayMs: number
): LocalMockRecord | null {
  if (!id.startsWith("mock_")) return null;
  const parts = id.split("_");
  // Format: mock_<createdAtMs>_<serviceName>_<shortHash>
  if (parts.length < 4) return null;
  const createdAtMs = Number(parts[1]);
  if (!Number.isFinite(createdAtMs) || createdAtMs <= 0) return null;
  const serviceName = parts.slice(2, -1).join("_");
  const svc = findMockService(serviceName);
  return {
    id,
    idempotencyKey: id,
    serviceName,
    number: formatMockUsNumber(id),
    totalCost: svc?.priceUsd ?? 0.5,
    state: "verificationPending",
    createdAtMs,
    endsAtMs: createdAtMs + DEFAULT_LOCAL_MOCK_TTL_MS,
    otpReadyAtMs: createdAtMs + otpDelayMs,
    otpCode: deterministicDigits(id + ":otp", 6),
    smsDelivered: false,
  };
}

// ---------------------------------------------------------------------------
// Public TextVerified API v2 methods
// ---------------------------------------------------------------------------

export async function listServices(
  params: {
    numberType?: NumberType;
    reservationType?: ReservationType;
  } = {},
  options: TextVerifiedClientOptions = {}
): Promise<TextVerifiedService[]> {
  const env = options.env ?? process.env;
  if (isLocalMockFallback(env)) {
    return LOCAL_MOCK_SERVICES.map((s) => ({ ...s }));
  }

  const query = new URLSearchParams();
  query.set("numberType", params.numberType ?? "mobile");
  query.set("reservationType", params.reservationType ?? "verification");

  const { data } = await tvFetch<TextVerifiedService[]>(
    `/api/pub/v2/services?${query.toString()}`,
    { method: "GET" },
    options
  );
  const services = Array.isArray(data) ? data : [];

  // When running remote mock mode with credentials, surface test_* services first
  if (isTextVerifiedMockMode(env)) {
    const testServices = services.filter((s) =>
      s.serviceName.toLowerCase().startsWith("test_")
    );
    if (testServices.length > 0) return testServices;
  }
  return services;
}

export async function getVerificationPrice(
  input: {
    serviceName: string;
    capability?: ReservationCapability;
    numberType?: NumberType;
    areaCode?: boolean;
    carrier?: boolean;
  },
  options: TextVerifiedClientOptions = {}
): Promise<PricingSnapshot> {
  const env = options.env ?? process.env;
  if (isLocalMockFallback(env)) {
    const svc = findMockService(input.serviceName);
    if (!svc) {
      throw new TextVerifiedError(
        `Unknown mock service: ${input.serviceName}`,
        404,
        "service_not_found"
      );
    }
    return { serviceName: svc.serviceName, price: svc.priceUsd };
  }

  const { data } = await tvFetch<PricingSnapshot>(
    "/api/pub/v2/pricing/verifications",
    {
      method: "POST",
      body: JSON.stringify({
        serviceName: input.serviceName,
        areaCode: input.areaCode ?? false,
        carrier: input.carrier ?? false,
        numberType: input.numberType ?? "mobile",
        capability: input.capability ?? "sms",
      }),
    },
    options
  );

  if (!data || typeof data.price !== "number" || !Number.isFinite(data.price)) {
    throw new TextVerifiedError(
      "TextVerified returned an invalid verification price.",
      502,
      "invalid_price"
    );
  }
  return data;
}

function extractVerificationIdFromLink(
  link: TextVerifiedLink | null,
  locationHeader: string | null
): string | null {
  const raw = link?.href || locationHeader || "";
  if (!raw) return null;
  const match = raw.match(/\/verifications\/([^/?#]+)/i);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

export async function createVerification(
  input: {
    serviceName: string;
    capability?: ReservationCapability;
    maxPrice?: number | null;
    idempotencyKey: string;
    areaCodeSelectOption?: string[];
    carrierSelectOption?: string[];
  },
  options: TextVerifiedClientOptions = {}
): Promise<VerificationExpanded> {
  const env = options.env ?? process.env;
  const nowFn = options.now ?? Date.now;
  const otpDelayMs = options.mockOtpDelayMs ?? DEFAULT_LOCAL_MOCK_OTP_DELAY_MS;

  if (isLocalMockFallback(env)) {
    const existingId = localMockByIdempotency.get(input.idempotencyKey);
    if (existingId && localMockById.has(existingId)) {
      return materializeLocalMock(localMockById.get(existingId)!, nowFn());
    }

    const svc = findMockService(input.serviceName);
    if (!svc) {
      throw new TextVerifiedError(
        `Service "${input.serviceName}" is not available in mock mode.`,
        400,
        "service_not_found"
      );
    }

    if (
      typeof input.maxPrice === "number" &&
      Number.isFinite(input.maxPrice) &&
      svc.priceUsd > input.maxPrice + 1e-9
    ) {
      throw new TextVerifiedError(
        `Service price ($${svc.priceUsd.toFixed(2)}) exceeds maxPrice ($${input.maxPrice.toFixed(2)}).`,
        409,
        "max_price_exceeded"
      );
    }

    const createdAtMs = nowFn();
    const shortHash = crypto
      .createHash("sha256")
      .update(input.idempotencyKey)
      .digest("hex")
      .slice(0, 10);
    const id = `mock_${createdAtMs}_${svc.serviceName}_${shortHash}`;

    const rec: LocalMockRecord = {
      id,
      idempotencyKey: input.idempotencyKey,
      serviceName: svc.serviceName,
      number: formatMockUsNumber(id),
      totalCost: svc.priceUsd,
      state: "verificationPending",
      createdAtMs,
      endsAtMs: createdAtMs + DEFAULT_LOCAL_MOCK_TTL_MS,
      otpReadyAtMs: createdAtMs + otpDelayMs,
      otpCode: deterministicDigits(id + ":otp", 6),
      smsDelivered: false,
    };
    localMockById.set(id, rec);
    localMockByIdempotency.set(input.idempotencyKey, id);
    return materializeLocalMock(rec, createdAtMs);
  }

  // In remote mock mode with real credentials, require test_* service names
  // so real credits are never accidentally spent.
  if (
    isTextVerifiedMockMode(env) &&
    !input.serviceName.toLowerCase().startsWith("test_")
  ) {
    throw new TextVerifiedError(
      'Remote mock mode only permits "test_*" services. Set TEXTVERIFIED_MOCK_MODE=false for live verifications.',
      400,
      "mock_mode_test_service_required"
    );
  }

  const payload: Record<string, unknown> = {
    serviceName: input.serviceName,
    capability: input.capability ?? "sms",
  };
  if (typeof input.maxPrice === "number" && Number.isFinite(input.maxPrice)) {
    payload.maxPrice = input.maxPrice;
  }
  if (input.areaCodeSelectOption?.length) {
    payload.areaCodeSelectOption = input.areaCodeSelectOption;
  }
  if (input.carrierSelectOption?.length) {
    payload.carrierSelectOption = input.carrierSelectOption;
  }

  const { data, headers } = await tvFetch<TextVerifiedLink>(
    "/api/pub/v2/verifications",
    {
      method: "POST",
      body: JSON.stringify(payload),
      idempotencyKey: input.idempotencyKey,
    },
    options
  );

  const id = extractVerificationIdFromLink(data, headers.get("location"));
  if (!id) {
    throw new TextVerifiedError(
      "TextVerified did not return a verification resource link.",
      502,
      "missing_verification_id"
    );
  }

  return getVerification(id, options);
}

export async function getVerification(
  id: string,
  options: TextVerifiedClientOptions = {}
): Promise<VerificationExpanded> {
  const env = options.env ?? process.env;
  const nowFn = options.now ?? Date.now;
  const otpDelayMs = options.mockOtpDelayMs ?? DEFAULT_LOCAL_MOCK_OTP_DELAY_MS;

  if (isLocalMockFallback(env)) {
    let rec = localMockById.get(id);
    if (!rec) {
      rec = reconstructStatelessMock(id, nowFn(), otpDelayMs) ?? undefined;
      if (rec) localMockById.set(id, rec);
    }
    if (!rec) {
      throw new TextVerifiedError("Verification not found.", 404, "not_found");
    }
    return materializeLocalMock(rec, nowFn());
  }

  const { data } = await tvFetch<VerificationExpanded>(
    `/api/pub/v2/verifications/${encodeURIComponent(id)}`,
    { method: "GET" },
    options
  );
  if (!data) {
    throw new TextVerifiedError("Verification not found.", 404, "not_found");
  }
  return data;
}

export async function listSms(
  params: {
    reservationId?: string;
    to?: string;
    reservationType?: ReservationType;
  },
  options: TextVerifiedClientOptions = {}
): Promise<TextVerifiedSms[]> {
  const env = options.env ?? process.env;
  const nowFn = options.now ?? Date.now;
  const otpDelayMs = options.mockOtpDelayMs ?? DEFAULT_LOCAL_MOCK_OTP_DELAY_MS;

  if (isLocalMockFallback(env)) {
    const id = params.reservationId;
    if (!id) return [];
    let rec = localMockById.get(id);
    if (!rec) {
      rec = reconstructStatelessMock(id, nowFn(), otpDelayMs) ?? undefined;
      if (rec) localMockById.set(id, rec);
    }
    if (!rec) return [];
    materializeLocalMock(rec, nowFn());
    if (!rec.smsDelivered) return [];
    const svc = findMockService(rec.serviceName);
    const label = svc?.label ?? rec.serviceName;
    return [
      {
        id: `sms_${rec.id}`,
        from: label,
        to: rec.number,
        createdAt: new Date(rec.otpReadyAtMs).toISOString(),
        smsContent: `Your ${label} verification code is ${rec.otpCode}. Do not share this code.`,
        parsedCode: rec.otpCode,
        encrypted: false,
      },
    ];
  }

  const query = new URLSearchParams();
  if (params.reservationId) query.set("reservationId", params.reservationId);
  if (params.to) query.set("to", params.to);
  query.set("reservationType", params.reservationType ?? "verification");

  const { data } = await tvFetch<{ data?: TextVerifiedSms[] }>(
    `/api/pub/v2/sms?${query.toString()}`,
    { method: "GET" },
    options
  );
  return Array.isArray(data?.data) ? data.data : [];
}

export async function cancelVerification(
  id: string,
  options: TextVerifiedClientOptions = {}
): Promise<void> {
  const env = options.env ?? process.env;
  const nowFn = options.now ?? Date.now;
  const otpDelayMs = options.mockOtpDelayMs ?? DEFAULT_LOCAL_MOCK_OTP_DELAY_MS;

  if (isLocalMockFallback(env)) {
    let rec = localMockById.get(id);
    if (!rec) {
      rec = reconstructStatelessMock(id, nowFn(), otpDelayMs) ?? undefined;
      if (rec) localMockById.set(id, rec);
    }
    if (!rec) {
      throw new TextVerifiedError("Verification not found.", 404, "not_found");
    }
    if (rec.state === "verificationCompleted") {
      throw new TextVerifiedError(
        "Verification already completed and cannot be cancelled.",
        400,
        "already_completed"
      );
    }
    rec.state = "verificationCanceled";
    return;
  }

  await tvFetch<unknown>(
    `/api/pub/v2/verifications/${encodeURIComponent(id)}/cancel`,
    { method: "POST" },
    options
  );
}

export async function reportVerification(
  id: string,
  options: TextVerifiedClientOptions = {}
): Promise<void> {
  const env = options.env ?? process.env;
  const nowFn = options.now ?? Date.now;
  const otpDelayMs = options.mockOtpDelayMs ?? DEFAULT_LOCAL_MOCK_OTP_DELAY_MS;

  if (isLocalMockFallback(env)) {
    let rec = localMockById.get(id);
    if (!rec) {
      rec = reconstructStatelessMock(id, nowFn(), otpDelayMs) ?? undefined;
      if (rec) localMockById.set(id, rec);
    }
    if (!rec) {
      throw new TextVerifiedError("Verification not found.", 404, "not_found");
    }
    if (rec.state === "verificationCompleted") {
      throw new TextVerifiedError(
        "Verification already completed and cannot be reported.",
        400,
        "already_completed"
      );
    }
    rec.state = "verificationReported";
    return;
  }

  await tvFetch<unknown>(
    `/api/pub/v2/verifications/${encodeURIComponent(id)}/report`,
    { method: "POST" },
    options
  );
}

export async function getAccountBalance(
  options: TextVerifiedClientOptions = {}
): Promise<TextVerifiedAccount> {
  const env = options.env ?? process.env;
  if (isLocalMockFallback(env)) {
    return {
      username: "galago-mock@textverified.local",
      currentBalance: 100.0,
    };
  }

  const { data } = await tvFetch<TextVerifiedAccount>(
    "/api/pub/v2/account/me",
    { method: "GET" },
    options
  );
  if (!data) {
    throw new TextVerifiedError("Could not read TextVerified account.", 502);
  }
  return data;
}

// ---------------------------------------------------------------------------
// Webhook signature verification (HMAC-SHA512, Base64, X-Webhook-Signature)
// ---------------------------------------------------------------------------

const SIGNATURE_PREFIX = "HMAC-SHA512=";

/**
 * Validates TextVerified's X-Webhook-Signature header:
 *   X-Webhook-Signature: HMAC-SHA512=<base64(hmac_sha512(secret, rawBody))>
 */
export function computeWebhookSignature(
  rawBody: string | Buffer,
  secret: string
): string {
  const digest = crypto
    .createHmac("sha512", secret)
    .update(rawBody)
    .digest("base64");
  return `${SIGNATURE_PREFIX}${digest}`;
}

export function verifyWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null | undefined,
  secret: string | undefined = process.env.TEXTVERIFIED_WEBHOOK_SECRET
): boolean {
  if (!secret || !secret.trim() || !signatureHeader) return false;
  const trimmed = signatureHeader.trim();
  if (!trimmed.startsWith(SIGNATURE_PREFIX)) return false;

  const providedB64 = trimmed.slice(SIGNATURE_PREFIX.length).trim();
  if (!providedB64) return false;

  const expectedB64 = crypto
    .createHmac("sha512", secret.trim())
    .update(rawBody)
    .digest("base64");

  const providedBuf = Buffer.from(providedB64, "utf8");
  const expectedBuf = Buffer.from(expectedB64, "utf8");
  if (providedBuf.length !== expectedBuf.length) return false;

  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}
