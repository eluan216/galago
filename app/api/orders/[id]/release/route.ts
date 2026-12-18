/**
 * POST /api/orders/[id]/release
 * Admin / internal only. Users cannot self-refund a processing order.
 * Use POST .../cancel for pre-dispatch cancel (held + no provider id).
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminRequest } from "@/lib/security/admin-session";
import { apiError, logServerError } from "@/lib/security/http";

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

    if (
      !(await requireAdminRequest({
        userId: user?.id,
        adminSecretHeader: req.headers.get("x-galago-admin-secret"),
      }))
    ) {
      return apiError(403, "Forbidden");
    }

    const admin = createAdminClient();
    const { data: order } = await admin
      .from("orders")
      .select("id, user_id")
      .eq("id", id)
      .maybeSingle();
    if (!order) return apiError(404, "Order not found");

    const { data: result, error } = await admin.rpc("release_order", {
      p_user_id: order.user_id,
      p_order_id: id,
    });
    if (error) {
      logServerError("release_order", error);
      return apiError(500, "Failed to release");
    }
    const value = result as Record<string, unknown>;
    if (!value.ok) return apiError(404, "Order not found");
    return NextResponse.json(value);
  } catch (err) {
    logServerError("release_order", err);
    return apiError(500, "Failed to release");
  }
}
