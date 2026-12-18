/**
 * GET /api/cron/orders-sync
 * Bulk-poll provider status for open marketplace orders and settle/release.
 * Also reports orders still held with no provider dispatch past
 * STUCK_HELD_MINUTES (default 15). Optional Resend / Telegram alerts never
 * block the sync.
 * Auth: Authorization: Bearer <CRON_SECRET> or x-galago-admin-secret.
 * Vercel Cron sends Authorization: Bearer <CRON_SECRET> when configured.
 */

import { NextRequest, NextResponse } from "next/server";
import { notifyStuckHeldOrders, type StuckOrderAlertResult } from "@/lib/ops/alerts";
import {
  emptyStuckHeldReport,
  loadStuckHeldOrders,
  type StuckHeldReport,
} from "@/lib/ops/stuck-orders";
import {
  isOwletEnabled,
  mapOwletStatus,
  owletOrderStatus,
} from "@/lib/providers/owlet";
import { isCronAuthorized } from "@/lib/security/cron";
import { apiError, logServerError } from "@/lib/security/http";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

function logStuckHeld(report: StuckHeldReport) {
  if (report.count === 0) return;
  console.warn(
    `[stuck_held_orders] ${report.count} held without provider dispatch (threshold ${report.threshold_minutes}m): ${report.orders
      .map((order) => order.id)
      .join(", ")}`
  );
}

export async function GET(req: NextRequest) {
  try {
    if (!isCronAuthorized(req.headers)) return apiError(401, "Unauthorized");

    const admin = createAdminClient();
    let stuck: StuckHeldReport = emptyStuckHeldReport();
    let alert: StuckOrderAlertResult = { email: "skipped", telegram: "skipped" };
    try {
      stuck = await loadStuckHeldOrders(admin);
      logStuckHeld(stuck);
      alert = await notifyStuckHeldOrders(stuck.orders, {
        thresholdMinutes: stuck.threshold_minutes,
      });
    } catch (error) {
      logServerError("cron_stuck_held", error);
      // Keep provider sync running when the held-order check cannot be read.
      stuck = { ...emptyStuckHeldReport(), ok: false, count: 0, orders: [] };
      alert = { email: "skipped", telegram: "skipped" };
    }

    if (!isOwletEnabled()) {
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason: "owlet_off",
        stuck_held: stuck,
        alert,
      });
    }

    const { data: open, error } = await admin
      .from("orders")
      .select("id, user_id, status, quantity, provider_order_id")
      .in("status", ["held", "processing", "partial"])
      .not("provider_order_id", "is", null)
      .order("updated_at", { ascending: true })
      .limit(40);

    if (error) {
      logServerError("cron_orders_list", error);
      return apiError(500, "Failed to list orders", {
        stuck_held: stuck,
        alert,
      });
    }

    const results: Array<Record<string, unknown>> = [];

    for (const order of open || []) {
      try {
        const remote = await owletOrderStatus(String(order.provider_order_id));
        if (remote.error) {
          results.push({ id: order.id, error: "provider_status" });
          continue;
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
            results.push({ id: order.id, action: "settle_partial", delivered });
            continue;
          }
        }

        if (mapped.action === "settle" || mapped.action === "settle_partial") {
          await admin.rpc("complete_order", {
            p_user_id: order.user_id,
            p_order_id: order.id,
          });
          results.push({ id: order.id, action: "settle" });
          continue;
        }

        if (mapped.action === "release") {
          await admin.rpc("release_order", {
            p_user_id: order.user_id,
            p_order_id: order.id,
          });
          results.push({ id: order.id, action: "release" });
          continue;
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
        results.push({
          id: order.id,
          action: mapped.action,
          provider: remote.status,
        });
      } catch (err) {
        logServerError("cron_order_one", err);
        results.push({ id: order.id, error: "exception" });
      }
    }

    return NextResponse.json({
      ok: true,
      scanned: (open || []).length,
      results,
      stuck_held: stuck,
      alert,
    });
  } catch (err) {
    logServerError("cron_orders_sync", err);
    return apiError(500, "Cron sync failed");
  }
}
