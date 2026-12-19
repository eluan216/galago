import type { SupabaseClient } from "@supabase/supabase-js";
import {
  mapOwletStatus,
  owletOrdersStatus,
  type OwletOrderStatus,
} from "@/lib/providers/owlet";
import { logServerError } from "@/lib/security/http";

export type OpenProviderOrder = {
  id: string;
  user_id: string;
  status: string;
  quantity: number;
  provider_order_id: string | null;
};

export async function applyProviderStatus(
  admin: SupabaseClient,
  order: OpenProviderOrder,
  remote: OwletOrderStatus
): Promise<Record<string, unknown>> {
  if (remote.error) {
    logServerError("provider_status", remote.error);
    return { id: order.id, error: "provider_status" };
  }
  const mapped = mapOwletStatus(remote.status);

  if (mapped.action === "settle_partial") {
    const remains = Number(remote.remains);
    const delivered = Number.isFinite(remains)
      ? Math.min(
          order.quantity,
          Math.max(0, order.quantity - Math.floor(remains))
        )
      : null;
    if (delivered !== null && delivered < order.quantity) {
      await admin.rpc("settle_partial_order", {
        p_user_id: order.user_id,
        p_order_id: order.id,
        p_delivered_qty: delivered,
      });
      return { id: order.id, action: "settle_partial", delivered };
    }
  }

  if (mapped.action === "settle" || mapped.action === "settle_partial") {
    await admin.rpc("complete_order", {
      p_user_id: order.user_id,
      p_order_id: order.id,
    });
    return { id: order.id, action: "settle" };
  }

  if (mapped.action === "release") {
    await admin.rpc("release_order", {
      p_user_id: order.user_id,
      p_order_id: order.id,
    });
    return { id: order.id, action: "release" };
  }

  if (mapped.action === "processing" && order.status !== "processing") {
    await admin
      .from("orders")
      .update({
        status: "processing",
        updated_at: new Date().toISOString(),
      })
      .eq("id", order.id);
  }
  return { id: order.id, action: mapped.action };
}

export async function syncOpenProviderOrders(
  admin: SupabaseClient,
  orders: OpenProviderOrder[]
): Promise<Array<Record<string, unknown>>> {
  const withIds = orders.filter((order) => order.provider_order_id);
  const ids = withIds.map((order) => String(order.provider_order_id));
  const remote = ids.length ? await owletOrdersStatus(ids) : {};
  const results: Array<Record<string, unknown>> = [];
  for (const order of withIds) {
    try {
      const status = remote[String(order.provider_order_id)] || {
        error: "missing",
      };
      results.push(await applyProviderStatus(admin, order, status));
    } catch (err) {
      logServerError("order_sync_one", err);
      results.push({ id: order.id, error: "exception" });
    }
  }
  return results;
}
