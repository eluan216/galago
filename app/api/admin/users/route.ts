import { NextResponse } from "next/server";
import { loadAdminUsers } from "@/lib/ops/admin-queries";
import { requireDashboardAdmin } from "@/lib/security/admin-session";
import { apiError, logServerError } from "@/lib/security/http";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await requireDashboardAdmin();
  if (!session.ok) return apiError(session.status, session.error);
  try {
    const users = await loadAdminUsers(createAdminClient());
    return NextResponse.json({ users });
  } catch (error) {
    logServerError("admin_users", error);
    return apiError(500, "Could not load users");
  }
}
