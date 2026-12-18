import { NextRequest, NextResponse } from "next/server";
import { loadAdminOrders } from "@/lib/ops/admin-queries";
import { requireDashboardAdmin } from "@/lib/security/admin-session";
import { apiError, logServerError } from "@/lib/security/http";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const STATUSES = new Set(["held", "processing", "partial", "completed", "failed"]);

export async function GET(req: NextRequest) {
  const session = await requireDashboardAdmin();
  if (!session.ok) return apiError(session.status, session.error);
  try {
    const status = req.nextUrl.searchParams.get("status");
    if (status && !STATUSES.has(status)) {
      return apiError(400, "Unknown order status");
    }
    const orders = await loadAdminOrders(createAdminClient(), status);
    return NextResponse.json({ orders });
  } catch (error) {
    logServerError("admin_orders", error);
    return apiError(500, "Could not load orders");
  }
}
