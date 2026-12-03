/**
 * POST /api/orders/[id]/complete
 * Admin / internal only. Users must not self-settle.
 * Settlement comes from provider sync or ops with ADMIN_API_SECRET / ADMIN_USER_IDS.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/security/admin";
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

    const adminOk = requireAdmin({
      userId: user?.id,
      adminSecretHeader: req.headers.get("x-galago-admin-secret"),
    });
    if (!adminOk) {
      return apiError(403, "Forbidden");
    }

    if (!user && !requireAdmin({ adminSecretHeader: req.headers.get("x-galago-admin-secret") })) {
      return apiError(401, "Unauthorized");
    }

    const admin = createAdminClient();
    const { data: order } = await admin
      .from("orders")
      .select("id, user_id")
      .eq("id", id)
      .maybeSingle();
    if (!order) return apiError(404, "Order not found");

    // When using user-admin list, restrict to own unless secret header present
    if (
      user &&
      !requireAdmin({ adminSecretHeader: req.headers.get("x-galago-admin-secret") }) &&
      order.user_id !== user.id
    ) {
      return apiError(404, "Order not found");
    }

    const { data: result, error } = await admin.rpc("complete_order", {
      p_user_id: order.user_id,
      p_order_id: id,
    });
    if (error) {
      logServerError("complete_order", error);
      return apiError(500, "Failed to complete");
    }
    const value = result as Record<string, unknown>;
    if (!value.ok) return apiError(404, "Order not found");
    return NextResponse.json(value);
  } catch (err) {
    logServerError("complete_order", err);
    return apiError(500, "Failed to complete");
  }
}
