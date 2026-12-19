/**
 * POST /api/catalog/sync
 * Pull the live service list and upsert it into platforms → services →
 * offers. Rates are stored as NGN. Throttled to once every 6 hours.
 *
 * Body { force: true } skips the TTL. Only an admin session or admin secret
 * may force a rebuild.
 *
 * GET /api/catalog/sync
 * Ops refresh: runs the same sync only while catalog_sync.refresh_requested_at
 * is set, then clears it. Requires cron or admin credentials.
 */

import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isOwletEnabled, owletServices } from "@/lib/providers/owlet";
import {
  buildCatalogPlan,
  staleOfferCodes,
} from "@/lib/providers/owlet-catalog";
import { orderProfitKobo } from "@/lib/marketplace/pricing";
import { CATALOG_UNAVAILABLE, SERVICE_UNAVAILABLE } from "@/lib/marketplace/whitelabel";
import { requireAdminRequest } from "@/lib/security/admin-session";
import { isCronAuthorized } from "@/lib/security/cron";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimit } from "@/lib/security/rate-limit";

export const maxDuration = 60;

const SYNC_TTL_MS = 6 * 60 * 60 * 1000;
const OFFER_CHUNK = 400;

async function pruneStaleOffers(
  admin: SupabaseClient,
  liveCodes: string[]
): Promise<number> {
  const { data, error } = await admin
    .from("offers")
    .select("id, provider_code")
    .eq("is_active", true);
  if (error) throw error;
  const stale = staleOfferCodes(
    liveCodes,
    (data || []).map((row) => String(row.provider_code || ""))
  );
  if (!stale.length) return 0;
  const staleIds = (data || [])
    .filter((row) => stale.includes(String(row.provider_code || "")))
    .map((row) => row.id);
  for (let i = 0; i < staleIds.length; i += OFFER_CHUNK) {
    const { error: updateError } = await admin
      .from("offers")
      .update({ is_active: false })
      .in("id", staleIds.slice(i, i + OFFER_CHUNK));
    if (updateError) throw updateError;
  }
  return staleIds.length;
}

async function deactivateEmptyCatalog(admin: SupabaseClient) {
  const { data: activeOffers, error } = await admin
    .from("offers")
    .select("service_id")
    .eq("is_active", true);
  if (error) throw error;
  const liveServiceIds = new Set(
    (activeOffers || [])
      .map((row) => row.service_id)
      .filter((id): id is string => typeof id === "string")
  );

  const { data: services, error: serviceError } = await admin
    .from("services")
    .select("id, platform_id")
    .eq("is_active", true);
  if (serviceError) throw serviceError;

  const emptyServices = (services || [])
    .filter((row) => !liveServiceIds.has(row.id))
    .map((row) => row.id);
  if (emptyServices.length) {
    await admin.from("services").update({ is_active: false }).in("id", emptyServices);
  }

  const livePlatforms = new Set(
    (services || [])
      .filter((row) => liveServiceIds.has(row.id) && row.platform_id)
      .map((row) => row.platform_id as string)
  );
  const { data: platforms, error: platformError } = await admin
    .from("platforms")
    .select("id")
    .eq("is_active", true);
  if (platformError) throw platformError;
  const emptyPlatforms = (platforms || [])
    .map((row) => row.id as string)
    .filter((id) => !livePlatforms.has(id));
  if (emptyPlatforms.length) {
    await admin
      .from("platforms")
      .update({ is_active: false })
      .in("id", emptyPlatforms);
  }
}

async function runSync(admin: SupabaseClient, force: boolean) {
  try {
    const { data: lastRun } = await admin
      .from("catalog_sync")
      .select("synced_at, service_count")
      .eq("provider", "owlet")
      .maybeSingle();

    if (!force && lastRun?.synced_at) {
      const age = Date.now() - Date.parse(lastRun.synced_at);
      if (Number.isFinite(age) && age >= 0 && age < SYNC_TTL_MS) {
        return NextResponse.json({
          ok: true,
          skipped: true,
          offers: lastRun.service_count,
          synced_at: lastRun.synced_at,
        });
      }
    }

    if (!isOwletEnabled()) {
      return NextResponse.json(
        { error: CATALOG_UNAVAILABLE },
        { status: 503 }
      );
    }

    const live = await owletServices();
    const plan = buildCatalogPlan(live);

    if (plan.offers.length === 0) {
      return NextResponse.json(
        { error: SERVICE_UNAVAILABLE },
        { status: 502 }
      );
    }

    await admin.from("galago_settings").upsert(
      {
        key: "order_profit_kobo",
        value: String(orderProfitKobo()),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "key" }
    );

    const { error: platformError } = await admin
      .from("platforms")
      .upsert(plan.platforms, { onConflict: "id" });
    if (platformError) throw platformError;

    if (force) {
      await admin
        .from("services")
        .update({ is_active: false })
        .eq("is_active", true);
    }

    const { data: serviceRows, error: serviceError } = await admin
      .from("services")
      .upsert(plan.services, { onConflict: "platform_id,name" })
      .select("id, name, platform_id");
    if (serviceError) throw serviceError;

    const serviceIds = new Map<string, string>();
    for (const row of serviceRows ?? []) {
      serviceIds.set(`${row.platform_id}|${row.name}`, row.id);
    }

    const offers = plan.offers.flatMap((offer) => {
      const serviceId = serviceIds.get(offer.service_key);
      if (!serviceId) return [];
      const { service_key: _serviceKey, ...rest } = offer;
      return [{ ...rest, service_id: serviceId }];
    });

    for (let i = 0; i < offers.length; i += OFFER_CHUNK) {
      const { error } = await admin
        .from("offers")
        .upsert(offers.slice(i, i + OFFER_CHUNK), {
          onConflict: "provider_code",
        });
      if (error) throw error;
    }

    const pruned = await pruneStaleOffers(
      admin,
      plan.offers.map((offer) => offer.provider_code)
    );
    await deactivateEmptyCatalog(admin);

    await admin.from("catalog_sync").upsert(
      {
        provider: "owlet",
        synced_at: new Date().toISOString(),
        service_count: offers.length,
        fx_rate: null,
        note: `${plan.platforms.length} platforms, ${plan.services.length} services, pruned ${pruned}`,
        refresh_requested_at: null,
      },
      { onConflict: "provider" }
    );

    return NextResponse.json({
      ok: true,
      skipped: false,
      platforms: plan.platforms.length,
      services: plan.services.length,
      offers: offers.length,
      pruned,
      synced_at: new Date().toISOString(),
    });
  } catch (err) {
    logServerError("catalog_sync", err);
    return NextResponse.json(
      { error: "Catalogue sync failed" },
      { status: 502 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rl = rateLimit(`catalog_sync:${clientKey(req, user.id)}`, 10, 60_000);
    if (!rl.ok) {
      return apiError(429, "Too many requests", {
        retry_after: rl.retryAfterSec,
      });
    }

    let force = false;
    try {
      const body = await req.json();
      force = Boolean(body?.force);
    } catch {
      force = false;
    }

    if (
      force &&
      !(await requireAdminRequest({
        userId: user.id,
        adminSecretHeader: req.headers.get("x-galago-admin-secret"),
      }))
    ) {
      force = false;
    }

    return runSync(createAdminClient(), force);
  } catch (err) {
    logServerError("catalog_sync", err);
    return NextResponse.json(
      { error: "Catalogue sync failed" },
      { status: 502 }
    );
  }
}

/** Ops/cron refresh — only while a refresh has been requested in the database. */
export async function GET(req: NextRequest) {
  try {
    if (!isCronAuthorized(req.headers)) {
      return apiError(401, "Unauthorized");
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .from("catalog_sync")
      .select("refresh_requested_at")
      .eq("provider", "owlet")
      .maybeSingle();
    if (error) throw error;

    if (!data?.refresh_requested_at) {
      return NextResponse.json(
        { error: "No catalogue refresh requested" },
        { status: 403 }
      );
    }

    return runSync(admin, true);
  } catch (err) {
    logServerError("catalog_sync_requested", err);
    return NextResponse.json(
      { error: "Catalogue sync failed" },
      { status: 502 }
    );
  }
}
