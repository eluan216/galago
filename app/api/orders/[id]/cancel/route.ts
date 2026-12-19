/**
 * POST /api/orders/[id]/cancel
 * Users may cancel a held order before dispatch, or request a provider cancel
 * when the offer supports it and the order is still active.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isOwletEnabled, owletCancel } from "@/lib/providers/owlet";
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

    const rl = rateLimit(`cancel:${clientKey(req, user.id)}`, 20, 60_000);
    if (!rl.ok) {
      return apiError(429, "Too many requests", {
        retry_after: rl.retryAfterSec,
      });
    }

    const admin = createAdminClient();
    const { data: order } = await admin
      .from("orders")
      .select("id, user_id, status, provider_order_id, offer_id, metadata")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!order) return apiError(404, "Order not found");

    if (order.status === "held" && !order.provider_order_id) {
      const { data: result, error } = await admin.rpc("release_order", {
        p_user_id: user.id,
        p_order_id: id,
      });
      if (error) {
        logServerError("cancel_order", error);
        return apiError(500, "Failed to cancel");
      }
      const value = result as Record<string, unknown>;
      if (!value.ok) return apiError(400, "Could not cancel order");
      return NextResponse.json({ ok: true, ...value });
    }

    if (!["held", "processing", "partial"].includes(order.status)) {
      return apiError(409, "This order can no longer be cancelled");
    }
    if (!order.provider_order_id) {
      return apiError(409, "This order can no longer be cancelled");
    }

    const { data: offer } = await admin
      .from("offers")
      .select("cancel")
      .eq("id", order.offer_id)
      .maybeSingle();
    if (!offer?.cancel) {
      return apiError(409, "Cancellation is not available for this order");
    }
    if (!isOwletEnabled()) return apiError(503, SERVICE_UNAVAILABLE);

    try {
      const cancelled = await owletCancel([String(order.provider_order_id)]);
      const row = cancelled[0];
      if (!row?.ok) {
        logServerError("provider_cancel", row?.error || "cancel rejected");
        return apiError(502, SERVICE_UNAVAILABLE);
      }
    } catch (error) {
      logServerError("provider_cancel", error);
      return apiError(502, SERVICE_UNAVAILABLE);
    }

    const metadata =
      order.metadata && typeof order.metadata === "object"
        ? (order.metadata as Record<string, unknown>)
        : {};
    await admin
      .from("orders")
      .update({
        metadata: {
          ...metadata,
          cancel_requested_at: new Date().toISOString(),
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);

    const { data: result, error } = await admin.rpc("release_order", {
      p_user_id: user.id,
      p_order_id: id,
    });
    if (error) {
      logServerError("cancel_order_release", error);
      return apiError(500, "Failed to cancel");
    }
    const value = result as Record<string, unknown>;
    if (!value.ok) return apiError(400, "Could not cancel order");
    await admin.from("order_events").insert({
      order_id: id,
      status: "failed",
      note: "Cancelled and hold released",
    });
    return NextResponse.json({ ok: true, ...value });
  } catch (err) {
    logServerError("cancel_order", err);
    return apiError(500, "Failed to cancel");
  }
}
