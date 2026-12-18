/**
 * POST /api/admin/orders/[id]/release
 * Release a confirmed-stuck held marketplace order (held, no provider ref).
 * Dashboard admins only. Uses release_order and writes admin_audit_log.
 */

import { NextRequest, NextResponse } from "next/server";
import { requireDashboardAdmin } from "@/lib/security/admin-session";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimit } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireDashboardAdmin();
  if (!session.ok) return apiError(session.status, session.error);

  const rl = rateLimit(`admin_release:${clientKey(req, session.userId)}`, 20, 60_000);
  if (!rl.ok) {
    return apiError(429, "Too many requests", { retry_after: rl.retryAfterSec });
  }

  try {
    const { id } = await params;
    const admin = createAdminClient();
    const { data: order } = await admin
      .from("orders")
      .select("id, user_id, status, provider_order_id, amount_kobo")
      .eq("id", id)
      .maybeSingle();
    if (!order) return apiError(404, "Order not found");
    if (order.status !== "held" || order.provider_order_id) {
      return apiError(
        409,
        "Only held orders that never reached the provider can be released here."
      );
    }

    const { data: result, error } = await admin.rpc("release_order", {
      p_user_id: order.user_id,
      p_order_id: id,
    });
    if (error) {
      logServerError("admin_release_order", error);
      return apiError(500, "Failed to release");
    }
    const value = result as Record<string, unknown>;
    if (!value.ok) return apiError(400, "Could not release order");

    const { error: auditError } = await admin.from("admin_audit_log").insert({
      actor_user_id: session.userId,
      action: "release_stuck_held_order",
      target_type: "order",
      target_id: id,
      detail: {
        user_id: order.user_id,
        amount_kobo: order.amount_kobo,
        already_processed: value.already_processed === true,
      },
    });
    if (auditError) logServerError("admin_audit_log", auditError);

    await admin.from("order_events").insert({
      order_id: id,
      status: "failed",
      note: `Admin ${session.userId.slice(0, 8)} released a stuck hold`,
    });

    return NextResponse.json({ ok: true, ...value });
  } catch (error) {
    logServerError("admin_release_order", error);
    return apiError(500, "Failed to release");
  }
}
