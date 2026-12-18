/**
 * GET /api/providers/owlet/services
 * Live Owlet catalogue. Admin only — vendor rates are not a user-facing API.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isOwletEnabled, owletServices } from "@/lib/providers/owlet";
import { requireAdminRequest } from "@/lib/security/admin-session";
import { apiError, logServerError } from "@/lib/security/http";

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
      return NextResponse.json(
        { error: "Owlet is not configured." },
        { status: 503 }
      );
    }

    const services = await owletServices();
    return NextResponse.json({
      count: services.length,
      services: services.map((s) => ({
        id: s.service,
        name: s.name,
        category: s.category,
        type: s.type,
        rate: s.rate,
        min: Number(s.min),
        max: Number(s.max),
        refill: s.refill,
        cancel: s.cancel,
      })),
    });
  } catch (err) {
    logServerError("owlet_services", err);
    return NextResponse.json(
      { error: "Failed to load provider services" },
      { status: 502 }
    );
  }
}
