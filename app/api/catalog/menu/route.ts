import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  buildOrderMenu,
  type MenuOfferRow,
  type MenuPlatformRow,
  type MenuServiceRow,
} from "@/lib/catalog/menu";
import { fetchAllRows } from "@/lib/supabase/paginate";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimit } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Platforms + services for the New Order picker. Built with the admin client
 * because browser roles cannot read `offers` aggregates (column-level grants),
 * and paged past PostgREST's 1,000-row cap.
 */
export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return apiError(401, "Unauthorized");

    const rl = rateLimit(`catalog_menu:${clientKey(req, user.id)}`, 60, 60_000);
    if (!rl.ok) {
      return apiError(429, "Too many requests", {
        retry_after: rl.retryAfterSec,
      });
    }

    const admin = createAdminClient();
    const [platforms, services, offers] = await Promise.all([
      fetchAllRows<MenuPlatformRow>(async (from, to) => {
        const { data, error } = await admin
          .from("platforms")
          .select("id, name, sort_order, is_active")
          .eq("is_active", true)
          .order("id", { ascending: true })
          .range(from, to);
        return { data: (data ?? []) as MenuPlatformRow[], error };
      }),
      fetchAllRows<MenuServiceRow>(async (from, to) => {
        const { data, error } = await admin
          .from("services")
          .select("id, name, platform_id, category, action, is_active")
          .eq("is_active", true)
          .order("id", { ascending: true })
          .range(from, to);
        return { data: (data ?? []) as MenuServiceRow[], error };
      }),
      fetchAllRows<MenuOfferRow>(async (from, to) => {
        const { data, error } = await admin
          .from("offers")
          .select("service_id")
          .eq("is_active", true)
          .order("id", { ascending: true })
          .range(from, to);
        return { data: (data ?? []) as MenuOfferRow[], error };
      }),
    ]);

    const menu = buildOrderMenu({ platforms, services, offers });
    return NextResponse.json(menu, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    logServerError("catalog_menu", err);
    return apiError(500, "Could not load catalogue");
  }
}
