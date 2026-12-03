/**
 * POST /api/orders/[id]/sync
 * Poll Owlet status and settle / release / mark processing.
 * Settlement only runs after provider status — not user self-serve.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  isOwletEnabled,
  mapOwletStatus,
  owletOrderStatus,
} from "@/lib/providers/owlet";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimit } from "@/lib/security/rate-limit";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return apiError(401, "Unauthorized");

    const rl = rateLimit(`order_sync:${clientKey(req, user.id)}`, 30, 60_000);
    if (!rl.ok) {
      return apiError(429, "Too many requests", {
        retry_after: rl.retryAfterSec,
      });
    }

    if (!isOwletEnabled()) {
      return apiError(503, "Provider sync is not enabled");
    }

    const admin = createAdminClient();
    const { data: order } = await admin
      .from("orders")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (!order) return apiError(404, "Order not found");

    if (["completed", "failed"].includes(order.status)) {
      return NextResponse.json({
        ok: true,
        status: order.status,
        message: "Order already final",
      });
    }

    if (!order.provider_order_id) {
      return apiError(400, "Order has not been dispatched to the provider yet");
    }

    const remote = await owletOrderStatus(order.provider_order_id);
    if (remote.error) {
      logServerError("owlet_status", remote.error);
      return apiError(502, "Provider status unavailable");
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
        const { data: result, error } = await admin.rpc(
          "settle_partial_order",
          {
            p_user_id: user.id,
            p_order_id: id,
            p_delivered_qty: delivered,
          }
        );
        if (error) {
          logServerError("settle_partial", error);
          return apiError(500, "Partial settle failed");
        }
        return NextResponse.json({
          ok: true,
          action: "settle_partial",
          delivered_qty: delivered,
          ordered_qty: order.quantity,
          provider_status: remote.status,
          result,
        });
      }
    }

    if (mapped.action === "settle" || mapped.action === "settle_partial") {
      const { data: result, error } = await admin.rpc("complete_order", {
        p_user_id: user.id,
        p_order_id: id,
      });
      if (error) {
        logServerError("complete_order_sync", error);
        return apiError(500, "Settle failed");
      }
      await admin.from("order_events").insert({
        order_id: id,
        status: "completed",
        note: `Provider status ${mapped.raw} → settled`,
      });
      return NextResponse.json({
        ok: true,
        action: "settle",
        provider_status: remote.status,
        result,
      });
    }

    if (mapped.action === "release") {
      const { data: result, error } = await admin.rpc("release_order", {
        p_user_id: user.id,
        p_order_id: id,
      });
      if (error) {
        logServerError("release_order_sync", error);
        return apiError(500, "Release failed");
      }
      await admin.from("order_events").insert({
        order_id: id,
        status: "failed",
        note: `Provider status ${mapped.raw} → hold released`,
      });
      return NextResponse.json({
        ok: true,
        action: "release",
        provider_status: remote.status,
        result,
      });
    }

    if (mapped.action === "processing" && order.status !== "processing") {
      await admin
        .from("orders")
        .update({ status: "processing", updated_at: new Date().toISOString() })
        .eq("id", id);
    }

    return NextResponse.json({
      ok: true,
      action: mapped.action,
      status: order.status,
      provider_status: remote.status,
    });
  } catch (err) {
    logServerError("order_sync", err);
    return apiError(500, "Sync failed");
  }
}
