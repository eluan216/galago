/**
 * POST /api/admin/users/[id]/role
 * Promote a user to admin or demote an admin back to user.
 * Uses the service-role client because profiles.role is trigger-locked.
 */

import { NextRequest, NextResponse } from "next/server";
import { evaluateRoleChange } from "@/lib/security/admin";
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

  const rl = rateLimit(`admin_role:${clientKey(req, session.userId)}`, 10, 60_000);
  if (!rl.ok) {
    return apiError(429, "Too many requests", { retry_after: rl.retryAfterSec });
  }

  let body: { role?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return apiError(400, "Invalid request");
  }

  try {
    const { id } = await params;
    const admin = createAdminClient();
    const { data: profile, error: loadError } = await admin
      .from("profiles")
      .select("id, role, email")
      .eq("id", id)
      .maybeSingle();
    if (loadError) {
      logServerError("admin_role_load", loadError);
      return apiError(500, "Could not load that user");
    }

    const decision = evaluateRoleChange({
      actorUserId: session.userId,
      targetUserId: id,
      nextRole: body.role,
      currentRole: profile?.role ?? (profile ? "user" : null),
    });
    if (!decision.ok) return apiError(decision.status, decision.error);

    if (profile?.role === decision.nextRole) {
      return NextResponse.json({
        ok: true,
        id: decision.targetUserId,
        role: decision.nextRole,
        unchanged: true,
      });
    }

    const { error: updateError } = await admin
      .from("profiles")
      .update({ role: decision.nextRole, updated_at: new Date().toISOString() })
      .eq("id", decision.targetUserId);
    if (updateError) {
      logServerError("admin_role_update", updateError);
      return apiError(500, "Could not update that user's role");
    }

    const { error: auditError } = await admin.from("admin_audit_log").insert({
      actor_user_id: session.userId,
      action: decision.nextRole === "admin" ? "promote_admin" : "demote_admin",
      target_type: "user",
      target_id: decision.targetUserId,
      detail: {
        previous_role: profile?.role ?? null,
        next_role: decision.nextRole,
        email: profile?.email ?? null,
      },
    });
    if (auditError) logServerError("admin_audit_log", auditError);

    return NextResponse.json({
      ok: true,
      id: decision.targetUserId,
      role: decision.nextRole,
    });
  } catch (error) {
    logServerError("admin_role", error);
    return apiError(500, "Could not update that user's role");
  }
}
