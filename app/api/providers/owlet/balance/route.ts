/** GET /api/providers/owlet/balance — admin only (operator wallet). */

import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isOwletEnabled, owletBalance } from "@/lib/providers/owlet";
import { requireAdminRequest } from "@/lib/security/admin-session";
import { apiError, logServerError } from "@/lib/security/http";
import { NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  try {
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

    if (!isOwletEnabled()) {
      return apiError(503, "Owlet not enabled");
    }
    const bal = await owletBalance();
    return NextResponse.json(bal);
  } catch (err) {
    logServerError("owlet_balance", err);
    return apiError(502, "Balance check failed");
  }
}
