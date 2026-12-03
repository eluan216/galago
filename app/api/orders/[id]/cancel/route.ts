/**
 * POST /api/orders/[id]/cancel
 * User may cancel only while status is held and provider has not been dispatched.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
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
      .select("id, user_id, status, provider_order_id")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!order) return apiError(404, "Order not found");
    if (order.status !== "held" || order.provider_order_id) {
      return apiError(
        409,
        "Order can only be cancelled before provider dispatch"
      );
    }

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
  } catch (err) {
    logServerError("cancel_order", err);
    return apiError(500, "Failed to cancel");
  }
}
