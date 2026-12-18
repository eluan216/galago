import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAuthorizedAdminUser, requireAdmin } from "@/lib/security/admin";

export type AdminSession =
  | { ok: true; userId: string; email: string | null }
  | { ok: false; status: 401 | 403; error: string };

async function lookupProfileRole(userId: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return typeof data?.role === "string" ? data.role : null;
}

/** Resolve the signed-in user and require bootstrap or profiles.role admin. */
export async function requireDashboardAdmin(): Promise<AdminSession> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { ok: false, status: 401, error: "Sign in required" };
    }
    const allowed = await isAuthorizedAdminUser(user.id, lookupProfileRole);
    if (!allowed) {
      return { ok: false, status: 403, error: "Forbidden" };
    }
    return { ok: true, userId: user.id, email: user.email ?? null };
  } catch {
    return { ok: false, status: 401, error: "Sign in required" };
  }
}

/** Session admin check for ops routes that also accept ADMIN_API_SECRET. */
export async function sessionUserIsAdmin(
  userId: string | null | undefined
): Promise<boolean> {
  return isAuthorizedAdminUser(userId, lookupProfileRole);
}

/** Ops routes: admin secret, bootstrap id, or profiles.role admin. */
export async function requireAdminRequest(opts: {
  userId?: string | null;
  adminSecretHeader?: string | null;
}): Promise<boolean> {
  if (requireAdmin({ adminSecretHeader: opts.adminSecretHeader })) return true;
  return sessionUserIsAdmin(opts.userId);
}
