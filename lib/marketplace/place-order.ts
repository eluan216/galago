import { createAdminClient } from "@/lib/supabase/admin";
import {
  isOwletEnabled,
  isOwletServiceCode,
  owletAddOrder,
} from "@/lib/providers/owlet";
import { logServerError, validateTargetLink } from "@/lib/security/http";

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
  | { ok: false; code: "invalid_request" }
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

/**
 * Hold wallet funds and dispatch a marketplace order.
 * Uses the service-role client: hold_order is not executable by anon or authenticated.
 */
export async function placeMarketplaceOrder(input: {
  userId: string;
  offerId: string;
  quantity: number;
  targetLink: unknown;
  idempotencyKey: string;
}): Promise<PlaceOrderResult> {
  if (!OFFER_ID.test(input.offerId)) return { ok: false, code: "invalid_request" };
  if (!Number.isInteger(input.quantity) || input.quantity < 1) {
    return { ok: false, code: "invalid_request" };
  }
  const idempotencyKey = input.idempotencyKey.trim();
  if (!idempotencyKey || idempotencyKey.length > 200) {
    return { ok: false, code: "invalid_request" };
  }

  const link = validateTargetLink(input.targetLink);
  if (!link.ok) return { ok: false, code: "invalid_target", error: link.error };

  const admin = createAdminClient();
  const held = await holdOrder(admin, {
    userId: input.userId,
    offerId: input.offerId,
    quantity: input.quantity,
    targetLink: link.url,
    idempotencyKey,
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

async function holdOrder(
  admin: ReturnType<typeof createAdminClient>,
  input: {
    userId: string;
    offerId: string;
    quantity: number;
    targetLink: string;
    idempotencyKey: string;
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
  const remembered = asRecord(order.metadata).owlet_order_id;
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

  if (!order.target_link) {
    await releaseDispatchClaim(admin, order.id, metadata, claimedAt);
    return "failed";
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

  let providerOrderId: string | null = null;
  try {
    const added = await owletAddOrder({
      service: Number(code),
      link: order.target_link,
      quantity: Number(order.quantity),
    });
    providerOrderId = added.orderId;
    const marked: Record<string, unknown> = {
      ...metadata,
      provider: "owlet",
      owlet_service: Number(code),
      owlet_order_id: providerOrderId,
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
    logServerError("owlet_dispatch", error);
    if (providerOrderId) {
      throw error instanceof Error
        ? error
        : new Error("Could not record the provider order");
    }
    await releaseDispatchClaim(admin, order.id, metadata, claimedAt);
    await admin.from("order_events").insert({
      order_id: order.id,
      status: "held",
      note: "Provider dispatch failed (held for retry)",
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
        provider: "owlet",
        owlet_order_id: providerOrderId,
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
    note: `Dispatched to provider · ref ${providerOrderId}`,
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
