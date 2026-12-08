/**
 * GET /api/cron/orders-sync
 * Bulk-poll provider status for open marketplace orders and settle/release.
 * Auth: Authorization: Bearer <CRON_SECRET> or x-galago-admin-secret.
 * Vercel Cron sends Authorization: Bearer <CRON_SECRET> when configured.
 */

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  isOwletEnabled,
  mapOwletStatus,
  owletOrderStatus,
} from "@/lib/providers/owlet";
import { isAdminSecret } from "@/lib/security/admin";
import { apiError, logServerError } from "@/lib/security/http";

export const maxDuration = 60;

function authorized(req: NextRequest) {
  const auth = req.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && auth === `Bearer ${cronSecret}`) return true;
  if (isAdminSecret(req.headers.get("x-galago-admin-secret"))) return true;
  // Vercel Cron invokes with CRON_SECRET when set on the project
  if (cronSecret && req.headers.get("x-vercel-cron") === "1") return true;
  return false;
}

export async function GET(req: NextRequest) {
  try {
    if (!authorized(req)) return apiError(401, "Unauthorized");
    if (!isOwletEnabled()) {
      return NextResponse.json({ ok: true, skipped: true, reason: "owlet_off" });
    }

    const admin = createAdminClient();
    const { data: open, error } = await admin
      .from("orders")
      .select("id, user_id, status, quantity, provider_order_id")
      .in("status", ["held", "processing", "partial"])
      .not("provider_order_id", "is", null)
      .order("updated_at", { ascending: true })
      .limit(40);

    if (error) {
      logServerError("cron_orders_list", error);
      return apiError(500, "Failed to list orders");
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
    });
  } catch (err) {
    logServerError("cron_orders_sync", err);
    return apiError(500, "Cron sync failed");
  }
}
