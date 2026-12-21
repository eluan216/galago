/**
 * Upstream catalogue → Galago catalog.
 *
 * Legacy provider `rate` values are NGN per 1,000 units (or a fixed NGN
 * package price for Package / Custom Comments Package). Galago stores that
 * vendor rate for server-side charging and adds a silent flat order profit.
 *
 * With USD pricing (smm24h.com) the provider `rate` is USD. Galago stores the
 * provider USD rate (offers.rate_usd + metadata.provider_rate_usd), the
 * customer retail USD rate (metadata.customer_rate_usd = rate * (1 + markup%)),
 * and the customer retail NGN rate (offers.rate_ngn = customer USD * fx).
 * hold_order() prices USD offers from rate_usd + metadata.pricing.
 *
 * Services are grouped by platform + action (followers, views, likes…),
 * derived from the service *name* — not the platform category alone.
 */

import {
  isSupportedServiceType,
  normalizeServiceType,
} from "@/lib/marketplace/service-types";
import { sanitizeCatalogText } from "@/lib/marketplace/whitelabel";
import { flagEnabled, type OwletService } from "@/lib/providers/owlet";
import {
  buildUsdPricingSnapshot,
  type UsdPricingConfig,
} from "@/lib/marketplace/pricing";

const PLATFORM_ALIASES: Record<string, string> = {
  instagram: "Instagram",
  ig: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
  yt: "YouTube",
  twitter: "X (Twitter)",
  x: "X (Twitter)",
  telegram: "Telegram",
  tg: "Telegram",
  facebook: "Facebook",
  fb: "Facebook",
  spotify: "Spotify",
  soundcloud: "SoundCloud",
  twitch: "Twitch",
  kick: "Kick",
  discord: "Discord",
  threads: "Threads",
  linkedin: "LinkedIn",
  pinterest: "Pinterest",
  reddit: "Reddit",
  snapchat: "Snapchat",
  whatsapp: "WhatsApp",
  clubhouse: "Clubhouse",
  vimeo: "Vimeo",
  dailymotion: "Dailymotion",
  rumble: "Rumble",
  audiomack: "Audiomack",
  boomplay: "Boomplay",
  shazam: "Shazam",
  deezer: "Deezer",
  tidal: "Tidal",
  quora: "Quora",
  tumblr: "Tumblr",
  website: "Website & SEO",
  seo: "Website & SEO",
  traffic: "Website & SEO",
  shopee: "Shopee",
  bluesky: "Bluesky",
  apple: "Apple Music",
  itunes: "iTunes",
  vk: "VK",
  vkontakte: "VK",
  rubika: "Rubika",
  kwai: "Kwai",
  medium: "Medium",
  substack: "Substack",
  coinmarketcap: "CoinMarketCap",
  cmc: "CoinMarketCap",
  github: "GitHub",
  line: "Line",
  likee: "Likee",
  snackvideo: "SnackVideo",
  snack: "SnackVideo",
  audius: "Audius",
  mixcloud: "Mixcloud",
  napster: "Napster",
  tidalmusic: "Tidal",
  google: "Google",
  playstore: "Google Play",
  android: "Google Play",
  ios: "App Store",
  appstore: "App Store",
  tripadvisor: "Tripadvisor",
  yelp: "Yelp",
  trustpilot: "Trustpilot",
  amazon: "Amazon",
  ebay: "eBay",
  etsy: "Etsy",
  shopify: "Shopify",
  lazada: "Lazada",
  tokopedia: "Tokopedia",
  jumia: "Jumia",
  whatsappchannel: "WhatsApp",
  messenger: "Facebook",
  ok: "OK.ru",
  okru: "OK.ru",
  rutube: "Rutube",
  yandex: "Yandex",
  coub: "Coub",
  dribble: "Dribbble",
  dribbble: "Dribbble",
  behance: "Behance",
  flickr: "Flickr",
  imgur: "Imgur",
  tumblrblog: "Tumblr",
  onlyfans: "OnlyFans",
  fansly: "Fansly",
  patreon: "Patreon",
  kickstarter: "Kickstarter",
  producthunt: "Product Hunt",
  hackernews: "Hacker News",
  steam: "Steam",
  roblox: "Roblox",
  twitchtv: "Twitch",
  trovo: "Trovo",
  nonolive: "NonoLive",
  bigo: "Bigo Live",
  bigolive: "Bigo Live",
  chamet: "Chamet",
  tango: "Tango",
  likeeapp: "Likee",
  moj: "Moj",
  josh: "Josh",
  sharechat: "ShareChat",
  roposo: "Roposo",
  chingari: "Chingari",
  mx: "MX TakaTak",
  takatak: "MX TakaTak",
  reels: "Instagram",
};

/** Stable platform ids — never derive from display name alone when aliases collide
 *  (e.g. "Twitter" → twitter vs "X (Twitter)" → x-twitter). */
const PLATFORM_IDS: Record<string, string> = {
  "X (Twitter)": "x-twitter",
  "Website & SEO": "website-seo",
  "Apple Music": "apple-music",
  "Google Play": "google-play",
  "App Store": "app-store",
  "OK.ru": "ok-ru",
  "Bigo Live": "bigo-live",
  "MX TakaTak": "mx-takatak",
  "Product Hunt": "product-hunt",
  "Hacker News": "hacker-news",
};

const ACTIONS: Array<[string, string]> = [
  ["comment like", "comment_likes"],
  ["followers", "followers"],
  ["follower", "followers"],
  ["subscribers", "subscribers"],
  ["subscriber", "subscribers"],
  ["members", "members"],
  ["member", "members"],
  ["likes", "likes"],
  ["like", "likes"],
  ["views", "views"],
  ["view", "views"],
  ["plays", "plays"],
  ["play", "plays"],
  ["streams", "streams"],
  ["stream", "streams"],
  ["comments", "comments"],
  ["comment", "comments"],
  ["shares", "shares"],
  ["share", "shares"],
  ["reposts", "reposts"],
  ["repost", "reposts"],
  ["retweets", "reposts"],
  ["retweet", "reposts"],
  ["saves", "saves"],
  ["save", "saves"],
  ["votes", "votes"],
  ["vote", "votes"],
  ["traffic", "traffic"],
  ["reactions", "reactions"],
  ["reaction", "reactions"],
  ["impressions", "impressions"],
  ["impression", "impressions"],
  ["downloads", "downloads"],
  ["download", "downloads"],
  ["watch hour", "watch_hours"],
  ["listeners", "listeners"],
  ["listener", "listeners"],
  ["clicks", "clicks"],
  ["click", "clicks"],
];

const SERVICE_KINDS: Array<[string, string, string]> = [
  ["comment like", "💬", "Comment likes"],
  ["comment", "💬", "Comments"],
  ["dislike", "👎", "Dislikes"],
  ["chat bot", "💬", "Chat bots"],
  ["bot start", "🤖", "Bot starts"],
  ["space listener", "🎧", "Space listeners"],
  ["listener", "🎧", "Listeners"],
  ["post read", "👀", "Post reads"],
  ["pk battle", "⚔️", "Live PK battles"],
  ["like", "❤️", "Likes"],
  ["follower", "👥", "Followers"],
  ["follow", "👥", "Followers"],
  ["subscriber", "🔔", "Subscribers"],
  ["subscribe", "🔔", "Subscribers"],
  ["member", "👥", "Members"],
  ["connect", "👥", "Connections"],
  ["view", "👀", "Views"],
  ["watch hour", "⏱️", "Watch hours"],
  ["play", "▶️", "Plays"],
  ["stream", "🎧", "Streams"],
  ["sharing", "🔁", "Shares"],
  ["share", "🔁", "Shares"],
  ["repost", "🔁", "Reposts"],
  ["retweet", "🔁", "Reposts"],
  ["react", "👍", "Reactions"],
  ["save", "🔖", "Saves"],
  ["vote", "🗳️", "Votes"],
  ["poll", "🗳️", "Votes"],
  ["boost", "🚀", "Boosts"],
  ["impression", "📈", "Impressions"],
  ["traffic", "🌐", "Traffic"],
  ["visit", "🌐", "Visits"],
  ["download", "⬇️", "Downloads"],
  ["review", "⭐", "Reviews"],
  ["rating", "⭐", "Ratings"],
  ["mention", "📣", "Mentions"],
  ["invite", "📨", "Invites"],
  ["click", "👆", "Clicks"],
  ["story", "📖", "Stories"],
];

function serviceKind(text: string) {
  const lower = text.toLowerCase();
  for (const [needle, emoji, label] of SERVICE_KINDS) {
    if (lower.includes(needle)) return { emoji, label };
  }
  return null;
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Drop unpaired UTF-16 surrogates so Postgres/JSON never see a lone half. */
function stripLoneSurrogates(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += text[i]! + text[i + 1]!;
        i += 1;
      }
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) continue;
    out += text[i]!;
  }
  return out;
}

/**
 * Truncate by Unicode code points, never UTF-16 code units.
 * Flag emoji and other astral characters stay intact, and any lone
 * surrogate already present in provider text is removed first.
 */
export function safeTruncate(text: string, maxCodePoints: number): string {
  const cleaned = stripLoneSurrogates(String(text ?? ""));
  if (!Number.isFinite(maxCodePoints) || maxCodePoints <= 0) return "";
  return Array.from(cleaned).slice(0, Math.floor(maxCodePoints)).join("");
}

function catalogDbText(value: string): string {
  return safeTruncate(value, 1_000_000);
}

function stripServiceName(
  rawName: string,
  platformName: string,
  typeLabel: string
) {
  let cleaned = sanitizeCatalogText(rawName).replace(
    new RegExp(`\\[?\\s*${escapeRegExp(typeLabel)}\\s*\\]?`, "gi"),
    " "
  );
  for (const word of platformName.split(/\s+/)) {
    if (word.length < 3) continue;
    cleaned = cleaned.replace(new RegExp(`\\b${escapeRegExp(word)}\\b`, "gi"), " ");
  }
  return cleaned
    .replace(/[·|/]+/g, " ")
    .replace(/\(\s*\)|\[\s*\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function offerLabel(
  rawName: string,
  platformName: string,
  typeLabel: string
) {
  const cleaned = stripServiceName(rawName, platformName, typeLabel);
  const head = stripServiceName(
    rawName.split(/[|·]/)[0] || rawName,
    platformName,
    typeLabel
  );

  const kind =
    serviceKind(head) ?? serviceKind(cleaned) ?? serviceKind(rawName);
  if (kind) return `${kind.emoji} ${kind.label}`;

  const fallback = safeTruncate(
    sanitizeCatalogText(head || cleaned || rawName),
    60
  ).trim();
  return `⚡ ${fallback || "Engagement"}`;
}

export type OwletCatalogService = OwletService;

export type CatalogPlatformRow = {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
};

export type CatalogServiceRow = {
  platform_id: string;
  name: string;
  action: string;
  category: string;
  is_active: boolean;
};

export type CatalogOfferRow = {
  provider_code: string;
  name: string;
  rate_kobo: number;
  rate_ngn: number;
  rate_usd?: number | null;
  min_qty: number;
  max_qty: number;
  quality_tier: string;
  is_active: boolean;
  metadata: Record<string, unknown>;
  service_key: string;
  service_type: string;
  refill: boolean;
  cancel: boolean;
  dripfeed: boolean;
};

export type CatalogPlan = {
  platforms: CatalogPlatformRow[];
  services: CatalogServiceRow[];
  offers: CatalogOfferRow[];
};

export function platformNameFor(category: string): string {
  const tokens = category
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  for (const token of tokens) {
    const hit = PLATFORM_ALIASES[token];
    if (hit) return hit;
  }
  const joined = tokens.join("");
  if (PLATFORM_ALIASES[joined]) return PLATFORM_ALIASES[joined]!;
  return "Other";
}

export function platformIdFor(name: string) {
  if (PLATFORM_IDS[name]) return PLATFORM_IDS[name]!;
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "other"
  );
}

export function actionFor(text: string) {
  const lower = text.toLowerCase();
  for (const [needle, action] of ACTIONS) {
    if (lower.includes(needle)) return action;
  }
  return "engagement";
}

function resolveActionAndLabel(
  rawName: string,
  platformName: string,
  typeLabel: string,
  category: string
) {
  const cleaned = stripServiceName(rawName, platformName, typeLabel);
  const head = stripServiceName(
    rawName.split(/[|·]/)[0] || rawName,
    platformName,
    typeLabel
  );
  const kind =
    serviceKind(head) ?? serviceKind(cleaned) ?? serviceKind(rawName);

  const action =
    actionFor(head) !== "engagement"
      ? actionFor(head)
      : actionFor(cleaned) !== "engagement"
        ? actionFor(cleaned)
        : actionFor(rawName) !== "engagement"
          ? actionFor(rawName)
          : kind
            ? actionFor(kind.label)
            : actionFor(category);

  const serviceName = kind?.label ?? (action !== "engagement"
    ? action.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
    : "Engagement");

  return { action, serviceName };
}

function positiveInt(value: string | undefined) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}

function inferDripfeed(service: OwletCatalogService, typeLabel: string) {
  if (flagEnabled(service.dripfeed)) return true;
  const haystack = `${service.name || ""} ${service.category || ""} ${typeLabel}`.toLowerCase();
  return haystack.includes("drip");
}

export function staleOfferCodes(
  liveCodes: Iterable<string>,
  existingCodes: Iterable<string>
): string[] {
  const live = new Set(
    [...liveCodes].map((code) => String(code).trim()).filter(Boolean)
  );
  return [...existingCodes]
    .map((code) => String(code).trim())
    .filter((code) => code && !live.has(code));
}

export type CatalogOfferCleanupRow = {
  id: string;
  provider_code?: string | null;
  rate_ngn?: number | string | null;
  service_id?: string | null;
  is_active?: boolean | null;
};

export type CatalogServiceCleanupRow = {
  id: string;
  platform_id?: string | null;
  is_active?: boolean | null;
};

export type CatalogPlatformCleanupRow = {
  id: string;
  is_active?: boolean | null;
};

export function liveOfferCodeSet(liveCodes: Iterable<string>): Set<string> {
  return new Set(
    [...liveCodes].map((code) => String(code).trim()).filter(Boolean)
  );
}

/** Active offers missing from the live catalogue, or leftover pre-NGN rows. */
export function isStaleCatalogOffer(
  offer: Pick<CatalogOfferCleanupRow, "provider_code" | "rate_ngn">,
  liveCodes: Set<string>
): boolean {
  const code = String(offer.provider_code ?? "").trim();
  if (!code || !liveCodes.has(code)) return true;
  return offer.rate_ngn == null;
}

export function staleCatalogOfferIds(
  offers: CatalogOfferCleanupRow[],
  liveCodes: Iterable<string>
): string[] {
  const live = liveOfferCodeSet(liveCodes);
  return offers
    .filter((offer) => isStaleCatalogOffer(offer, live))
    .map((offer) => offer.id)
    .filter(Boolean);
}

export type CatalogActivationPlan = {
  activateServiceIds: string[];
  deactivateServiceIds: string[];
  activatePlatformIds: string[];
  deactivatePlatformIds: string[];
};

/**
 * A service or platform stays active only when at least one remaining active
 * offer still points at it. Rows that were wrongly deactivated are restored.
 */
export function catalogActivationPlan(input: {
  activeOffers: Array<Pick<CatalogOfferCleanupRow, "service_id">>;
  services: CatalogServiceCleanupRow[];
  platforms: CatalogPlatformCleanupRow[];
}): CatalogActivationPlan {
  const liveServiceIds = new Set(
    input.activeOffers
      .map((offer) => offer.service_id)
      .filter((id): id is string => typeof id === "string" && id.length > 0)
  );

  const activateServiceIds: string[] = [];
  const deactivateServiceIds: string[] = [];
  const livePlatformIds = new Set<string>();

  for (const service of input.services) {
    const shouldBeActive = liveServiceIds.has(service.id);
    if (shouldBeActive && service.platform_id) {
      livePlatformIds.add(service.platform_id);
    }
    if (shouldBeActive && service.is_active !== true) {
      activateServiceIds.push(service.id);
    } else if (!shouldBeActive && service.is_active !== false) {
      deactivateServiceIds.push(service.id);
    }
  }

  const activatePlatformIds: string[] = [];
  const deactivatePlatformIds: string[] = [];
  for (const platform of input.platforms) {
    const shouldBeActive = livePlatformIds.has(platform.id);
    if (shouldBeActive && platform.is_active !== true) {
      activatePlatformIds.push(platform.id);
    } else if (!shouldBeActive && platform.is_active !== false) {
      deactivatePlatformIds.push(platform.id);
    }
  }

  return {
    activateServiceIds,
    deactivateServiceIds,
    activatePlatformIds,
    deactivatePlatformIds,
  };
}

export type CatalogUsdPricing = UsdPricingConfig;

function roundTo(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

export function buildCatalogPlan(
  raw: OwletCatalogService[],
  usdPricing?: CatalogUsdPricing | null
): CatalogPlan {
  const platformMap = new Map<string, CatalogPlatformRow>();
  const serviceMap = new Map<string, CatalogServiceRow>();
  const candidates: Array<{
    row: Omit<CatalogOfferRow, "name">;
    label: string;
  }> = [];

  for (const s of raw) {
    const typeLabel = (s.type || "Default").trim();
    if (!isSupportedServiceType(typeLabel)) continue;
    const serviceType = normalizeServiceType(typeLabel) || "Default";

    const rate = Number(s.rate);
    const usd =
      usdPricing && usdPricing.fxRate > 0
        ? {
            providerRateUsd: rate,
            customerRateUsd: roundTo(
              rate * (1 + usdPricing.markupPercent / 100),
              8
            ),
          }
        : null;
    const storedRateNgn = usd
      ? roundTo(usd.customerRateUsd * usdPricing!.fxRate, 6)
      : rate;
    const min = positiveInt(s.min);
    const max = positiveInt(s.max);
    if (!Number.isFinite(rate) || rate <= 0) continue;
    if (min < 1 || max < min) continue;

    const category =
      catalogDbText(sanitizeCatalogText(s.category || s.name || "Other")) ||
      "Other";
    const rawName =
      catalogDbText(sanitizeCatalogText(s.name || category)) || category;
    const platformName = catalogDbText(
      platformNameFor(`${category} ${rawName}`)
    );
    const platformId = platformIdFor(platformName);
    if (!platformMap.has(platformId)) {
      platformMap.set(platformId, {
        id: platformId,
        name: platformName,
        sort_order: 0,
        is_active: true,
      });
    }

    const { action, serviceName } = resolveActionAndLabel(
      rawName,
      platformName,
      serviceType,
      category
    );

    const serviceKey = `${platformId}|${serviceName}`;
    if (!serviceMap.has(serviceKey)) {
      serviceMap.set(serviceKey, {
        platform_id: platformId,
        name: catalogDbText(serviceName),
        action,
        category: catalogDbText(serviceName),
        is_active: true,
      });
    }

    const refill = flagEnabled(s.refill);
    const cancel = flagEnabled(s.cancel);
    const dripfeed = inferDripfeed(s, serviceType);

    candidates.push({
      label: offerLabel(rawName, platformName, serviceType),
      row: {
        provider_code: String(s.service),
        // Kept for NOT NULL / sort compatibility. Charging uses rate_ngn.
        rate_kobo: Math.max(0.0001, (storedRateNgn * 100) / 1000),
        rate_ngn: storedRateNgn,
        ...(usd ? { rate_usd: usd.providerRateUsd } : {}),
        min_qty: min,
        max_qty: max,
        quality_tier: serviceType.toLowerCase().replace(/\s+/g, "-"),
        is_active: true,
        service_key: serviceKey,
        service_type: serviceType,
        refill,
        cancel,
        dripfeed,
        metadata: {
          provider: "fulfillment",
          service_id: s.service,
          service_type: serviceType,
          rate_ngn: storedRateNgn,
          ...(usd && usdPricing
            ? {
                provider_currency: "USD",
                provider_rate_usd: usd.providerRateUsd,
                customer_rate_usd: usd.customerRateUsd,
                customer_rate_ngn: storedRateNgn,
                fx_rate: usdPricing.fxRate,
                markup_percent: usdPricing.markupPercent,
                min_profit_usd: usdPricing.minProfitUsd,
                pricing: buildUsdPricingSnapshot({
                  providerRateUsd: usd.providerRateUsd,
                  markupPercent: usdPricing.markupPercent,
                  minProfitUsd: usdPricing.minProfitUsd,
                  fxRate: usdPricing.fxRate,
                }),
              }
            : {}),
          refill,
          cancel,
          dripfeed,
          action,
        },
      },
    });
  }

  const labelCounts = new Map<string, number>();
  for (const c of candidates) {
    labelCounts.set(c.label, (labelCounts.get(c.label) ?? 0) + 1);
  }

  const offers: CatalogOfferRow[] = candidates.map((c) => ({
    ...c.row,
    name: catalogDbText(
      sanitizeCatalogText(
        (labelCounts.get(c.label) ?? 0) > 1
          ? `${c.label} #${c.row.provider_code}`
          : c.label
      )
    ),
  }));

  offers.sort(
    (a, b) => a.rate_ngn - b.rate_ngn || a.name.localeCompare(b.name)
  );

  return {
    platforms: [...platformMap.values()].sort((a, b) =>
      a.name.localeCompare(b.name)
    ),
    services: [...serviceMap.values()].sort((a, b) =>
      a.name.localeCompare(b.name)
    ),
    offers,
  };
}
