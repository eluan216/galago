import { NextResponse } from "next/server";
import { vendorConfigurationStatus } from "@/lib/ops/vendor-status";
import { requireDashboardAdmin } from "@/lib/security/admin-session";
import { apiError } from "@/lib/security/http";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await requireDashboardAdmin();
  if (!session.ok) return apiError(session.status, session.error);
  return NextResponse.json({ vendors: vendorConfigurationStatus() });
}
