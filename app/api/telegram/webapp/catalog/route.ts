import { NextRequest } from "next/server";
import { logServerError } from "@/lib/security/http";
import { perThousandKobo } from "@/lib/telegram/money";
import { platformEmoji, sortPlatforms } from "@/lib/telegram/platforms";
import {
  cleanSearchQuery,
  readInitData,
  readPlatformFilter,
  readServiceFilter,
} from "@/lib/telegram/webapp";
import {
  authorizeWebApp,
  readJsonBody,
  webAppJson,
} from "@/lib/telegram/webapp-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type OfferRow = {
  id: string;
  name: string;
  rate_kobo: number | string;
  min_qty: number;
  max_qty: number;
  service_id: string;
};

const OFFERS_PER_SERVICE = 6;

function publicOffer(row: OfferRow) {
  const perThousand = perThousandKobo(row.rate_kobo);
  if (perThousand == null) return null;
  const min = Number(row.min_qty);
  const max = Number(row.max_qty);
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min) return null;
  return {
    id: String(row.id).toLowerCase(),
    name: String(row.name),
    rate_kobo: String(row.rate_kobo),
    per_1k_kobo: perThousand,
    min_qty: min,
    max_qty: max,
  };
}

export async function POST(request: NextRequest) {
  const body = await readJsonBody(request);
  const auth = await authorizeWebApp(request, readInitData(body));
  if (!auth.ok) return auth.response;
  if (!auth.account) {
    return webAppJson({ error: "Link your Galago account first.", code: "not_linked" }, 403);
  }

  const platform = readPlatformFilter(
    body && typeof body === "object" ? (body as { platformId?: unknown }).platformId : null
  );
  const service = readServiceFilter(
    body && typeof body === "object" ? (body as { serviceId?: unknown }).serviceId : null
  );
  if (!platform.ok || !service.ok) {
    return webAppJson({ error: "That catalogue filter is not valid" }, 400);
  }
  const query = cleanSearchQuery(
    body && typeof body === "object" ? (body as { query?: unknown }).query : ""
  );

  try {
    const { data: platformRows, error: platformError } = await auth.admin
      .from("platforms")
      .select("id, name")
      .eq("is_active", true)
      .order("name")
      .limit(200);
    if (platformError) throw new Error(platformError.message);
    const platforms = sortPlatforms(
      (platformRows || []).map((row) => ({
        id: String(row.id),
        name: String(row.name),
      }))
    ).map((row) => ({
      ...row,
      emoji: platformEmoji(row.id, row.name),
    }));

    if (service.value) {
      const { data: serviceRow, error: serviceError } = await auth.admin
        .from("services")
        .select("id, name, platform_id")
        .eq("id", service.value)
        .eq("is_active", true)
        .maybeSingle();
      if (serviceError) throw new Error(serviceError.message);
      if (!serviceRow) return webAppJson({ ok: true, platforms, services: [] });
      const { data: offerRows, error: offerError } = await auth.admin
        .from("offers")
        .select("id, name, rate_kobo, min_qty, max_qty, service_id")
        .eq("service_id", service.value)
        .eq("is_active", true)
        .order("rate_kobo")
        .limit(40);
      if (offerError) throw new Error(offerError.message);
      const platformName =
        platforms.find((row) => row.id === String(serviceRow.platform_id))?.name || "";
      return webAppJson({
        ok: true,
        platforms,
        services: [
          {
            id: String(serviceRow.id).toLowerCase(),
            name: String(serviceRow.name),
            platform_id: String(serviceRow.platform_id || ""),
            platform_name: platformName,
            offers: ((offerRows || []) as OfferRow[])
              .map(publicOffer)
              .filter((offer) => offer != null),
          },
        ],
      });
    }

    let serviceQuery = auth.admin
      .from("services")
      .select("id, name, platform_id")
      .eq("is_active", true)
      .order("name")
      .limit(platform.value || query ? 40 : 80);
    if (platform.value) serviceQuery = serviceQuery.eq("platform_id", platform.value);
    if (query) serviceQuery = serviceQuery.ilike("name", `%${query}%`);
    const { data: serviceRows, error: serviceError } = await serviceQuery;
    if (serviceError) throw new Error(serviceError.message);

    const merged = new Map<string, { id: string; name: string; platform_id: string }>();
    for (const row of serviceRows || []) {
        const id = String(row.id).toLowerCase();
        merged.set(id, {
          id,
          name: String(row.name),
          platform_id: String(row.platform_id || ""),
        });
    }

    if (query && !platform.value) {
      const matchedPlatforms = platforms
        .filter((row) => row.name.toLowerCase().includes(query.toLowerCase()))
        .map((row) => row.id);
      if (matchedPlatforms.length) {
        const { data: extra, error: extraError } = await auth.admin
          .from("services")
          .select("id, name, platform_id")
          .eq("is_active", true)
          .in("platform_id", matchedPlatforms)
          .order("name")
          .limit(40);
        if (extraError) throw new Error(extraError.message);
        for (const row of extra || []) {
        const id = String(row.id).toLowerCase();
        merged.set(id, {
          id,
          name: String(row.name),
          platform_id: String(row.platform_id || ""),
        });
        }
      }
    }

    const platformRank = new Map(platforms.map((row, index) => [row.id, index]));
    const services = [...merged.values()]
      .sort((a, b) => {
        const rank = (platformRank.get(a.platform_id) ?? 500) - (platformRank.get(b.platform_id) ?? 500);
        if (rank !== 0) return rank;
        return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
      })
      .slice(0, 36);

    const serviceIds = services.map((row) => row.id);
    const offersByService = new Map<string, OfferRow[]>();
    if (serviceIds.length) {
      const { data: offerRows, error: offerError } = await auth.admin
        .from("offers")
        .select("id, name, rate_kobo, min_qty, max_qty, service_id")
        .in("service_id", serviceIds)
        .eq("is_active", true)
        .order("rate_kobo")
        .limit(400);
      if (offerError) throw new Error(offerError.message);
      for (const row of (offerRows || []) as OfferRow[]) {
        const serviceId = String(row.service_id).toLowerCase();
        const bucket = offersByService.get(serviceId) || [];
        if (bucket.length < OFFERS_PER_SERVICE) bucket.push({ ...row, service_id: serviceId });
        offersByService.set(serviceId, bucket);
      }
    }

    return webAppJson({
      ok: true,
      platforms,
      services: services
        .map((row) => ({
          id: row.id,
          name: row.name,
          platform_id: row.platform_id,
          platform_name: platforms.find((item) => item.id === row.platform_id)?.name || "",
          offers: (offersByService.get(row.id) || [])
            .map(publicOffer)
            .filter((offer) => offer != null),
        }))
        .filter((row) => row.offers.length > 0),
    });
  } catch (error) {
    logServerError("telegram_webapp_catalog", error);
    return webAppJson({ error: "Could not load marketplace services" }, 500);
  }
}
