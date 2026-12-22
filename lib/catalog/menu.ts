/**
 * New Order catalogue menu.
 *
 * The browser must not read `offers` directly: since the marketplace pricing
 * lockdown, `authenticated` only has column-level SELECT on a few offer
 * columns, so an embedded `offers(count)` from the client fails with 403 and
 * every platform looks empty. The menu is therefore built server-side with the
 * admin client, and only platforms / services that have at least one active
 * offer are returned.
 */

export type MenuPlatformRow = {
  id: string;
  name: string;
  sort_order?: number | null;
  is_active?: boolean | null;
};

export type MenuServiceRow = {
  id: string;
  name: string;
  platform_id: string | null;
  category: string | null;
  action: string | null;
  is_active?: boolean | null;
};

export type MenuOfferRow = {
  service_id: string | null;
  is_active?: boolean | null;
};

export type MenuPlatform = { id: string; name: string };

export type MenuService = {
  id: string;
  name: string;
  platform_id: string | null;
  category: string | null;
  action: string;
  offerCount: number;
};

export type OrderMenu = {
  platforms: MenuPlatform[];
  services: MenuService[];
  defaultPlatformId: string;
};

export const PREFERRED_DEFAULT_PLATFORM = "instagram";

function isActive(value: boolean | null | undefined) {
  // Rows default to active; only an explicit false hides them.
  return value !== false;
}

function comparePlatforms(a: MenuPlatformRow, b: MenuPlatformRow) {
  const sa = Number(a.sort_order ?? 0);
  const sb = Number(b.sort_order ?? 0);
  if (sa !== sb) return sa - sb;
  return a.name.localeCompare(b.name);
}

/** Prefer Instagram when it has options, otherwise the first populated platform. */
export function defaultPlatformId(platforms: MenuPlatform[]): string {
  const preferred = platforms.find(
    (p) =>
      p.id.toLowerCase() === PREFERRED_DEFAULT_PLATFORM ||
      p.name.trim().toLowerCase() === PREFERRED_DEFAULT_PLATFORM
  );
  return (preferred ?? platforms[0])?.id ?? "";
}

export function buildOrderMenu(input: {
  platforms: MenuPlatformRow[];
  services: MenuServiceRow[];
  offers: MenuOfferRow[];
}): OrderMenu {
  const offerCounts = new Map<string, number>();
  for (const offer of input.offers) {
    if (!offer.service_id || !isActive(offer.is_active)) continue;
    offerCounts.set(offer.service_id, (offerCounts.get(offer.service_id) ?? 0) + 1);
  }

  const activePlatformIds = new Set(
    input.platforms.filter((p) => isActive(p.is_active)).map((p) => p.id)
  );

  const services: MenuService[] = input.services
    .filter(
      (s) =>
        isActive(s.is_active) &&
        !!s.platform_id &&
        activePlatformIds.has(s.platform_id) &&
        (offerCounts.get(s.id) ?? 0) > 0
    )
    .map((s) => ({
      id: s.id,
      name: s.name,
      platform_id: s.platform_id,
      category: s.category,
      action: s.action || "engagement",
      offerCount: offerCounts.get(s.id) ?? 0,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const populated = new Set(services.map((s) => s.platform_id));
  const platforms: MenuPlatform[] = input.platforms
    .filter((p) => isActive(p.is_active) && populated.has(p.id))
    .sort(comparePlatforms)
    .map((p) => ({ id: p.id, name: p.name }));

  return { platforms, services, defaultPlatformId: defaultPlatformId(platforms) };
}

/**
 * Keep the user's current platform when it is still populated; otherwise fall
 * back to the default (Instagram, or the first populated platform).
 */
export function resolveSelectedPlatform(
  current: string,
  menu: Pick<OrderMenu, "platforms" | "defaultPlatformId">
): string {
  if (current && menu.platforms.some((p) => p.id === current)) return current;
  return menu.defaultPlatformId;
}
