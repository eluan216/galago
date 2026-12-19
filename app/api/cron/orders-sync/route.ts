/**
 * GET /api/cron/orders-sync
 * Bulk-poll provider status for open marketplace orders and settle/release.
 * Uses the provider batch status API (up to 100 ids per call).
 * Also reports orders still held with no provider dispatch past
 * STUCK_HELD_MINUTES (default 15). Optional Resend / Telegram alerts never
 * block the sync.
 * Auth: Authorization: Bearer <CRON_SECRET> or x-galago-admin-secret.
 * Vercel Cron sends Authorization: Bearer <CRON_SECRET> when configured.
 */

import { NextRequest, NextResponse } from "next/server";
import { notifyStuckHeldOrders, type StuckOrderAlertResult } from "@/lib/ops/alerts";
import { refreshProviderBalanceAlert } from "@/lib/ops/provider-balance";
import {
  emptyStuckHeldReport,
  loadStuckHeldOrders,
  type StuckHeldReport,
} from "@/lib/ops/stuck-orders";
import { isOwletEnabled } from "@/lib/providers/owlet";
import { syncOpenProviderOrders } from "@/lib/marketplace/sync-orders";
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
      stuck = { ...emptyStuckHeldReport(), ok: false, count: 0, orders: [] };
      alert = { email: "skipped", telegram: "skipped" };
    }

    if (!isOwletEnabled()) {
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason: "fulfillment_off",
        stuck_held: stuck,
        alert,
      });
    }

    const providerBalance = await refreshProviderBalanceAlert(admin);

    const { data: open, error } = await admin
      .from("orders")
      .select("id, user_id, status, quantity, provider_order_id")
      .in("status", ["held", "processing", "partial"])
      .not("provider_order_id", "is", null)
      .order("updated_at", { ascending: true })
      .limit(100);

    if (error) {
      logServerError("cron_orders_list", error);
      return apiError(500, "Failed to list orders", {
        stuck_held: stuck,
        alert,
      });
    }

    const results = await syncOpenProviderOrders(admin, open || []);

    return NextResponse.json({
      ok: true,
      scanned: (open || []).length,
      results,
      stuck_held: stuck,
      alert,
      provider_balance: {
        checked: providerBalance.checked,
        low: providerBalance.low,
      },
    });
  } catch (err) {
    logServerError("cron_orders_sync", err);
    return apiError(500, "Cron sync failed");
  }
}
