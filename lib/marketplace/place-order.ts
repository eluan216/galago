import { createAdminClient } from "@/lib/supabase/admin";
import {
  isOwletEnabled,
  isOwletServiceCode,
  owletAddOrder,
} from "@/lib/providers/owlet";
import { logServerError } from "@/lib/security/http";
import { normalizeOrderInput } from "@/lib/marketplace/order-input";
import { userFacingProviderError } from "@/lib/marketplace/whitelabel";

const DISPATCH_CLAIM_MS = 120_000;
const OFFER_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MarketplaceDispatch = "sent" | "skipped" | "failed" | "pending";

export type PlaceOrderResult =
  | {
      ok: true;
      orderId: string;
      amountKobo: number;
      status: string;
      balanceAfterKobo: number | null;
      dispatch: MarketplaceDispatch;
      providerOrderId: string | null;
    }
  | { ok: false; code: "invalid_target"; error: string }
  | { ok: false; code: "invalid_request"; error?: string }
  | { ok: false; code: "offer_not_found" }
  | {
      ok: false;
      code: "invalid_quantity";
      minQty: number | null;
      maxQty: number | null;
    }
  | {
      ok: false;
      code: "insufficient_balance";
      needKobo: number;
      balanceKobo: number;
    }
  | { ok: false; code: "rejected" };

type OfferRow = {
  id: string;
  provider_code: string | null;
  min_qty: number;
  max_qty: number;
  service_type: string | null;
  dripfeed: boolean | null;
  rate_ngn: number | string | null;
  metadata: unknown;
};

type OrderRow = {
  id: string;
  user_id: string;
  offer_id: string;
  quantity: number;
  target_link: string | null;
  status: string;
  amount_kobo: number;
  provider_order_id: string | null;
  metadata: unknown;
};

export function dispatchPlan(
  providerOrderId: string | null,
  claimAt: string | null,
  now: number
): "already" | "claim" | "reclaim" | "wait" {
  if (providerOrderId) return "already";
  if (!claimAt) return "claim";
  const claimed = Date.parse(claimAt);
  if (!Number.isFinite(claimed) || now - claimed >= DISPATCH_CLAIM_MS) {
    return "reclaim";
  }
  return "wait";
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function numberOrNull(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isUniqueViolation(error: { code?: string; message?: string }): boolean {
  return error.code === "23505" || /duplicate key/i.test(error.message || "");
}

function claimTimestamp(metadata: unknown): string | null {
  const value = asRecord(metadata).dispatch_claimed_at;
  return typeof value === "string" ? value : null;
}

function offerServiceType(offer: OfferRow): string {
  if (offer.service_type) return offer.service_type;
  const meta = asRecord(offer.metadata).service_type;
  return typeof meta === "string" && meta ? meta : "Default";
}

/**
 * Hold wallet funds and dispatch a marketplace order.
 * Uses the service-role client: hold_order is not executable by anon or authenticated.
 */
export async function placeMarketplaceOrder(input: {
  userId: string;
  offerId: string;
  quantity?: number;
  targetLink?: unknown;
  extras?: Record<string, unknown>;
  idempotencyKey: string;
}): Promise<PlaceOrderResult> {
  if (!OFFER_ID.test(input.offerId)) return { ok: false, code: "invalid_request" };
  const idempotencyKey = input.idempotencyKey.trim();
  if (!idempotencyKey || idempotencyKey.length > 200) {
    return { ok: false, code: "invalid_request" };
  }

  const admin = createAdminClient();
  const offer = await loadOffer(admin, input.offerId);
  if (!offer) return { ok: false, code: "offer_not_found" };

  const normalized = normalizeOrderInput(
    {
      serviceType: offerServiceType(offer),
      minQty: Number(offer.min_qty),
      maxQty: Number(offer.max_qty),
      dripfeed: Boolean(offer.dripfeed),
    },
    {
      ...(input.extras || {}),
      quantity: input.quantity ?? input.extras?.quantity,
      target_link: input.targetLink ?? input.extras?.target_link ?? input.extras?.link,
    }
  );
  if (!normalized.ok) {
    if (/quantity must be between/i.test(normalized.error)) {
      return {
        ok: false,
        code: "invalid_quantity",
        minQty: Number(offer.min_qty),
        maxQty: Number(offer.max_qty),
      };
    }
    if (/link|url|host/i.test(normalized.error)) {
      return { ok: false, code: "invalid_target", error: normalized.error };
    }
    return { ok: false, code: "invalid_request", error: normalized.error };
  }

  const held = await holdOrder(admin, {
    userId: input.userId,
    offerId: input.offerId,
    quantity: normalized.value.quantity,
    targetLink: normalized.value.targetLink,
    idempotencyKey,
    metadata: {
      billed_quantity: normalized.value.billedQuantity,
      service_type: normalized.value.serviceType,
      fulfillment: normalized.value.providerPayload,
      details: normalized.value.publicDetails,
    },
  });
  if (!held.ok) return held;

  const order = await loadOrder(
    admin,
    input.userId,
    held.orderId,
    idempotencyKey
  );
  let dispatch = await dispatchHeldOrder(admin, order);
  const latest = await loadOrder(admin, input.userId, order.id, idempotencyKey);
  if (latest.provider_order_id) dispatch = "sent";
  else if (dispatch === "sent") dispatch = "failed";
  const balanceAfterKobo =
    held.balanceAfterKobo ?? (await loadBalance(admin, input.userId));

  return {
    ok: true,
    orderId: latest.id,
    amountKobo: Number(latest.amount_kobo) || 0,
    status: latest.status,
    balanceAfterKobo,
    dispatch,
    providerOrderId: latest.provider_order_id,
  };
}

async function loadOffer(
  admin: ReturnType<typeof createAdminClient>,
  offerId: string
): Promise<OfferRow | null> {
  const { data, error } = await admin
    .from("offers")
    .select(
      "id, provider_code, min_qty, max_qty, service_type, dripfeed, rate_ngn, metadata, is_active"
    )
    .eq("id", offerId)
    .eq("is_active", true)
    .maybeSingle();
  if (error) throw new Error(`Could not load offer: ${error.message}`);
  return (data as OfferRow | null) ?? null;
}

async function holdOrder(
  admin: ReturnType<typeof createAdminClient>,
  input: {
    userId: string;
    offerId: string;
    quantity: number;
    targetLink: string;
    idempotencyKey: string;
    metadata: Record<string, unknown>;
  }
): Promise<
  | { ok: true; orderId: string; balanceAfterKobo: number | null }
  | Exclude<PlaceOrderResult, { ok: true }>
> {
  const { data, error } = await admin.rpc("hold_order", {
    p_user_id: input.userId,
    p_offer_id: input.offerId,
    p_quantity: input.quantity,
    p_target_link: input.targetLink,
    p_idempotency_key: input.idempotencyKey,
    p_order_metadata: input.metadata,
  });

  if (error) {
    if (!isUniqueViolation(error)) {
      logServerError("hold_order", error);
      throw new Error("Could not hold funds");
    }
    const existing = await loadOrderByKey(admin, input.userId, input.idempotencyKey);
    if (!existing) throw new Error("Could not hold funds");
    return { ok: true, orderId: existing.id, balanceAfterKobo: null };
  }

  const outcome = asRecord(data);
  if (outcome.ok === true) {
    const orderId = typeof outcome.order_id === "string" ? outcome.order_id : "";
    if (!orderId) throw new Error("Could not hold funds");
    return {
      ok: true,
      orderId,
      balanceAfterKobo: numberOrNull(outcome.balance_after_kobo),
    };
  }

  const code = typeof outcome.code === "string" ? outcome.code : "";
  if (code === "offer_not_found") return { ok: false, code: "offer_not_found" };
  if (code === "invalid_quantity") {
    return {
      ok: false,
      code: "invalid_quantity",
      minQty: numberOrNull(outcome.min_qty),
      maxQty: numberOrNull(outcome.max_qty),
    };
  }
  if (code === "insufficient_balance") {
    return {
      ok: false,
      code: "insufficient_balance",
      needKobo: numberOrNull(outcome.need_kobo) || 0,
      balanceKobo: numberOrNull(outcome.balance_kobo) || 0,
    };
  }
  if (code === "invalid_request") return { ok: false, code: "invalid_request" };
  return { ok: false, code: "rejected" };
}

async function loadOrder(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  orderId: string,
  idempotencyKey: string | null
): Promise<OrderRow> {
  const { data, error } = await admin
    .from("orders")
    .select(
      "id, user_id, offer_id, quantity, target_link, status, amount_kobo, provider_order_id, metadata"
    )
    .eq("id", orderId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`Could not load marketplace order: ${error.message}`);
  if (data) return data as OrderRow;
  if (idempotencyKey) {
    const byKey = await loadOrderByKey(admin, userId, idempotencyKey);
    if (byKey) return byKey;
  }
  throw new Error("Could not load marketplace order");
}

async function loadOrderByKey(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  idempotencyKey: string
): Promise<OrderRow | null> {
  const { data, error } = await admin
    .from("orders")
    .select(
      "id, user_id, offer_id, quantity, target_link, status, amount_kobo, provider_order_id, metadata"
    )
    .eq("user_id", userId)
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  if (error) throw new Error(`Could not load marketplace order: ${error.message}`);
  return (data as OrderRow | null) ?? null;
}

async function loadBalance(
  admin: ReturnType<typeof createAdminClient>,
  userId: string
): Promise<number | null> {
  const { data, error } = await admin
    .from("wallets")
    .select("balance_kobo")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return null;
  return numberOrNull(data?.balance_kobo);
}

async function dispatchHeldOrder(
  admin: ReturnType<typeof createAdminClient>,
  order: OrderRow
): Promise<MarketplaceDispatch> {
  const remembered = asRecord(order.metadata).fulfillment_order_id;
  if (typeof remembered === "string" && remembered && !order.provider_order_id) {
    await recordProviderOrder(admin, order, remembered, asRecord(order.metadata));
    return "sent";
  }
  if (!isOwletEnabled()) return "skipped";
  const plan = dispatchPlan(
    order.provider_order_id,
    claimTimestamp(order.metadata),
    Date.now()
  );
  if (plan === "already") return "sent";
  if (plan === "wait") return "pending";

  const claimedAt = new Date().toISOString();
  const metadata = asRecord(order.metadata);
  const claimed = await claimDispatch(admin, order, metadata, claimedAt, plan);
  if (!claimed) {
    const fresh = await loadOrder(admin, order.user_id, order.id, null);
    return fresh.provider_order_id ? "sent" : "pending";
  }

  const { data: offer, error: offerError } = await admin
    .from("offers")
    .select("provider_code")
    .eq("id", order.offer_id)
    .maybeSingle();
  if (offerError) {
    await releaseDispatchClaim(admin, order.id, metadata, claimedAt);
    throw new Error(`Could not load offer for dispatch: ${offerError.message}`);
  }

  const code = offer?.provider_code as string | null | undefined;
  if (!isOwletServiceCode(code)) {
    await releaseDispatchClaim(admin, order.id, metadata, claimedAt);
    return "skipped";
  }

  const fulfillment = asRecord(metadata.fulfillment);
  const payload: Record<string, string | number> = {
    service: Number(code),
  };
  for (const [key, value] of Object.entries(fulfillment)) {
    if (typeof value === "string" || typeof value === "number") {
      payload[key] = value;
    }
  }
  if (!payload.link && order.target_link) payload.link = order.target_link;
  if (payload.quantity == null && order.quantity) payload.quantity = order.quantity;

  let providerOrderId: string | null = null;
  try {
    const added = await owletAddOrder({
      service: Number(code),
      ...payload,
    });
    providerOrderId = added.orderId;
    const marked: Record<string, unknown> = {
      ...metadata,
      fulfillment_order_id: providerOrderId,
    };
    const { error: markError } = await admin
      .from("orders")
      .update({
        metadata: marked,
        updated_at: new Date().toISOString(),
      })
      .eq("id", order.id)
      .is("provider_order_id", null);
    if (markError) throw new Error(markError.message);
    await recordProviderOrder(admin, order, providerOrderId, marked);
    return "sent";
  } catch (error) {
    logServerError("order_dispatch", error);
    if (providerOrderId) {
      throw error instanceof Error
        ? error
        : new Error("Could not record the provider order");
    }
    await releaseDispatchClaim(admin, order.id, metadata, claimedAt);
    await admin.from("order_events").insert({
      order_id: order.id,
      status: "held",
      note: "Delivery dispatch failed (held for retry)",
    });
    return "failed";
  }
}

async function recordProviderOrder(
  admin: ReturnType<typeof createAdminClient>,
  order: OrderRow,
  providerOrderId: string,
  metadata: Record<string, unknown>
): Promise<void> {
  const rest = { ...metadata };
  delete rest.dispatch_claimed_at;
  const { data, error } = await admin
    .from("orders")
    .update({
      status: "processing",
      provider_order_id: providerOrderId,
      metadata: {
        ...rest,
        fulfillment_order_id: providerOrderId,
      },
      updated_at: new Date().toISOString(),
    })
    .eq("id", order.id)
    .is("provider_order_id", null)
    .select("id");
  if (error) throw new Error(error.message);
  if (!Array.isArray(data) || data.length === 0) return;
  await admin.from("order_events").insert({
    order_id: order.id,
    status: "processing",
    note: `Sent for delivery · ref ${providerOrderId}`,
  });
}

async function claimDispatch(
  admin: ReturnType<typeof createAdminClient>,
  order: OrderRow,
  metadata: Record<string, unknown>,
  claimedAt: string,
  plan: "claim" | "reclaim"
): Promise<boolean> {
  const patch = {
    metadata: { ...metadata, dispatch_claimed_at: claimedAt },
    updated_at: claimedAt,
  };
  const query = admin
    .from("orders")
    .update(patch)
    .eq("id", order.id)
    .is("provider_order_id", null);
  const filtered =
    plan === "claim"
      ? query.is("metadata->>dispatch_claimed_at", null)
      : query.eq(
          "metadata->>dispatch_claimed_at",
          String(metadata.dispatch_claimed_at || "")
        );
  const { data, error } = await filtered.select("id");
  if (error) throw new Error(`Could not claim order dispatch: ${error.message}`);
  return Array.isArray(data) && data.length > 0;
}

async function releaseDispatchClaim(
  admin: ReturnType<typeof createAdminClient>,
  orderId: string,
  metadata: Record<string, unknown>,
  claimedAt: string
): Promise<void> {
  const rest = { ...metadata };
  delete rest.dispatch_claimed_at;
  await admin
    .from("orders")
    .update({
      metadata: rest,
      updated_at: new Date().toISOString(),
    })
    .eq("id", orderId)
    .eq("metadata->>dispatch_claimed_at", claimedAt)
    .is("provider_order_id", null);
}

export { userFacingProviderError };
