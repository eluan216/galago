/**
 * GET /api/admin/orders/stuck
 * Held marketplace orders that never reached the provider.
 * Auth: x-galago-admin-secret, a bootstrap ADMIN_USER_IDS session, or
 * a signed-in user whose profiles.role is admin.
 */

import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { loadStuckHeldOrders } from "@/lib/ops/stuck-orders";
import { isAdminSecret } from "@/lib/security/admin";
import { requireAdminRequest } from "@/lib/security/admin-session";
import { apiError, logServerError } from "@/lib/security/http";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

async function sessionUserId(req: NextRequest): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return req.cookies.getAll();
      },
      setAll() {
        // This check only reads the session.
      },
    },
  });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

export async function GET(req: NextRequest) {
  try {
    const secret = req.headers.get("x-galago-admin-secret");
    const userId = isAdminSecret(secret) ? null : await sessionUserId(req);
    if (!(await requireAdminRequest({ userId, adminSecretHeader: secret }))) {
      return apiError(403, "Forbidden");
    }

    const report = await loadStuckHeldOrders(createAdminClient());
    return NextResponse.json(report);
  } catch (error) {
    logServerError("admin_stuck_orders", error);
    return apiError(500, "Failed to list stuck orders");
  }
}
