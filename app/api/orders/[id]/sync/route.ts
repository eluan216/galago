/**
 * POST /api/orders/[id]/sync
 * Refresh delivery status and settle / release / mark processing.
 * Settlement only runs after provider status — not user self-serve.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isOwletEnabled, owletOrderStatus } from "@/lib/providers/owlet";
import { applyProviderStatus } from "@/lib/marketplace/sync-orders";
import { SERVICE_UNAVAILABLE } from "@/lib/marketplace/whitelabel";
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
      return apiError(503, SERVICE_UNAVAILABLE);
    }

    const admin = createAdminClient();
    const { data: order } = await admin
      .from("orders")
      .select("id, user_id, status, quantity, provider_order_id")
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
      return apiError(400, "Order has not started delivery yet");
    }

    const remote = await owletOrderStatus(order.provider_order_id);
    if (remote.error) {
      logServerError("provider_status", remote.error);
      return apiError(502, SERVICE_UNAVAILABLE);
    }

    const result = await applyProviderStatus(admin, order, remote);
    return NextResponse.json({
      ok: true,
      action: result.action || "ok",
      status: order.status,
      delivered_qty: result.delivered,
    });
  } catch (err) {
    logServerError("order_sync", err);
    return apiError(500, "Sync failed");
  }
}
