/**
 * Catalog sync cleanup. Every read pages through PostgREST so pruning and
 * activation see the full offers / services / platforms tables.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  catalogActivationPlan,
  staleCatalogOfferIds,
  type CatalogOfferCleanupRow,
  type CatalogPlatformCleanupRow,
  type CatalogServiceCleanupRow,
} from "@/lib/providers/owlet-catalog";
import { chunkIds, fetchAllRows } from "@/lib/supabase/paginate";

export const CATALOG_UPDATE_CHUNK = 200;

async function fetchOrderedRows<T>(
  admin: SupabaseClient,
  table: "offers" | "services" | "platforms",
  columns: string,
  filters?: { is_active?: boolean }
): Promise<T[]> {
  return fetchAllRows<T>(async (from, to) => {
    let query = admin.from(table).select(columns).order("id", { ascending: true });
    if (filters?.is_active !== undefined) {
      query = query.eq("is_active", filters.is_active);
    }
    const { data, error } = await query.range(from, to);
    return {
      data: (data ?? []) as T[],
      error: error ? { message: error.message } : null,
    };
  });
}

async function setActiveByIds(
  admin: SupabaseClient,
  table: "offers" | "services" | "platforms",
  ids: string[],
  isActive: boolean
) {
  for (const chunk of chunkIds(ids, CATALOG_UPDATE_CHUNK)) {
    const { error } = await admin
      .from(table)
      .update({ is_active: isActive })
      .in("id", chunk);
    if (error) throw error;
  }
}

export async function fetchCatalogServiceKeys(admin: SupabaseClient) {
  return fetchOrderedRows<{ id: string; name: string; platform_id: string }>(
    admin,
    "services",
    "id, name, platform_id"
  );
}

export async function pruneStaleOffers(
  admin: SupabaseClient,
  liveCodes: string[]
): Promise<number> {
  const offers = await fetchOrderedRows<CatalogOfferCleanupRow>(
    admin,
    "offers",
    "id, provider_code, rate_ngn, service_id",
    { is_active: true }
  );
  const staleIds = staleCatalogOfferIds(offers, liveCodes);
  if (!staleIds.length) return 0;
  await setActiveByIds(admin, "offers", staleIds, false);
  return staleIds.length;
}

export async function syncCatalogActivation(admin: SupabaseClient) {
  const [activeOffers, services, platforms] = await Promise.all([
    fetchOrderedRows<CatalogOfferCleanupRow>(
      admin,
      "offers",
      "id, service_id",
      { is_active: true }
    ),
    fetchOrderedRows<CatalogServiceCleanupRow>(
      admin,
      "services",
      "id, platform_id, is_active"
    ),
    fetchOrderedRows<CatalogPlatformCleanupRow>(
      admin,
      "platforms",
      "id, is_active"
    ),
  ]);

  const plan = catalogActivationPlan({
    activeOffers,
    services,
    platforms,
  });

  await setActiveByIds(admin, "services", plan.deactivateServiceIds, false);
  await setActiveByIds(admin, "services", plan.activateServiceIds, true);
  await setActiveByIds(admin, "platforms", plan.deactivatePlatformIds, false);
  await setActiveByIds(admin, "platforms", plan.activatePlatformIds, true);

  return plan;
}
