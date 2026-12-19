import { validateTargetLink } from "@/lib/security/http";
import {
  SUBSCRIPTION_DELAYS,
  fieldsForServiceType,
  normalizeServiceType,
  type OrderField,
  type SupportedServiceType,
} from "@/lib/marketplace/service-types";
import { isPackageServiceType } from "@/lib/marketplace/pricing";

export type OfferOrderMeta = {
  serviceType: string;
  minQty: number;
  maxQty: number;
  dripfeed?: boolean;
};

export type NormalizedOrderInput = {
  serviceType: SupportedServiceType;
  /** Quantity stored on the order and checked against offer min/max. */
  quantity: number;
  /** Quantity used for vendor-cost math (drip-feed multiplies runs). */
  billedQuantity: number;
  targetLink: string;
  providerPayload: Record<string, string | number>;
  publicDetails: Record<string, string | number>;
};

export type OrderInputResult =
  | { ok: true; value: NormalizedOrderInput }
  | { ok: false; error: string };

const USERNAME = /^[A-Za-z0-9._-]{1,64}$/;
const HASHTAG = /^#?[A-Za-z0-9_]{1,100}$/;
const COUNTRY = /^[A-Za-z][A-Za-z .'-]{0,56}$/;
const EXPIRY = /^([1-9]|[12]\d|3[01])\/([1-9]|1[0-2])\/\d{4}$/;

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) {
    const n = Number(value.trim());
    return Number.isSafeInteger(n) ? n : null;
  }
  return null;
}

function lines(value: unknown, maxLines: number, maxLen: number): string[] | null {
  const text = asString(value);
  if (!text) return null;
  const rows = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (rows.length < 1 || rows.length > maxLines) return null;
  if (rows.some((line) => line.length > maxLen)) return null;
  return rows;
}

function requireLink(raw: unknown): { ok: true; url: string } | { ok: false; error: string } {
  return validateTargetLink(raw);
}

function inRange(quantity: number, min: number, max: number): boolean {
  return Number.isInteger(quantity) && quantity >= min && quantity <= max;
}

function dripFields(
  body: Record<string, unknown>,
  dripfeed: boolean
): { runs?: number; interval?: number } | { error: string } {
  const runs = body.runs == null || body.runs === "" ? null : asInt(body.runs);
  const interval =
    body.interval == null || body.interval === "" ? null : asInt(body.interval);
  if (runs == null && interval == null) return {};
  if (!dripfeed) return { error: "Drip-feed is not available for this option" };
  if (runs == null || interval == null) {
    return { error: "Drip-feed needs both runs and interval" };
  }
  if (runs < 1 || runs > 100) return { error: "Runs must be between 1 and 100" };
  if (interval < 1 || interval > 1440) {
    return { error: "Interval must be between 1 and 1440 minutes" };
  }
  return { runs, interval };
}

export function normalizeOrderInput(
  offer: OfferOrderMeta,
  body: Record<string, unknown>
): OrderInputResult {
  const serviceType = normalizeServiceType(offer.serviceType);
  if (!serviceType) {
    return { ok: false, error: "This option is not available right now" };
  }

  const payload: Record<string, string | number> = {};
  const publicDetails: Record<string, string | number> = {
    service_type: serviceType,
  };

  const needsLink = fieldsForServiceType(serviceType, {
    dripfeed: offer.dripfeed,
  }).includes("link");

  let targetLink = "";
  if (needsLink) {
    const link = requireLink(body.target_link ?? body.link);
    if (!link.ok) return link;
    targetLink = link.url;
    payload.link = targetLink;
    publicDetails.link = targetLink;
  }

  const setQuantity = (quantity: number): OrderInputResult | null => {
    if (!inRange(quantity, offer.minQty, offer.maxQty)) {
      return {
        ok: false,
        error: `Quantity must be between ${offer.minQty} and ${offer.maxQty}`,
      };
    }
    payload.quantity = quantity;
    publicDetails.quantity = quantity;
    return null;
  };

  switch (serviceType) {
    case "Default": {
      const quantity = asInt(body.quantity);
      if (quantity == null) return { ok: false, error: "Quantity is required" };
      const bad = setQuantity(quantity);
      if (bad) return bad;
      const drip = dripFields(body, Boolean(offer.dripfeed));
      if ("error" in drip) return { ok: false, error: drip.error };
      if (drip.runs && drip.interval) {
        payload.runs = drip.runs;
        payload.interval = drip.interval;
        publicDetails.runs = drip.runs;
        publicDetails.interval = drip.interval;
      }
      const billed = drip.runs ? quantity * drip.runs : quantity;
      return {
        ok: true,
        value: {
          serviceType,
          quantity,
          billedQuantity: billed,
          targetLink,
          providerPayload: payload,
          publicDetails,
        },
      };
    }
    case "Package": {
      const quantity = offer.minQty > 0 ? offer.minQty : 1;
      publicDetails.quantity = quantity;
      return {
        ok: true,
        value: {
          serviceType,
          quantity,
          billedQuantity: 1,
          targetLink,
          providerPayload: payload,
          publicDetails,
        },
      };
    }
    case "Custom Comments":
    case "Custom Comments Package": {
      const comments = lines(body.comments, offer.maxQty || 1000, 500);
      if (!comments) {
        return { ok: false, error: "Add one comment per line" };
      }
      if (serviceType === "Custom Comments") {
        const bad = setQuantity(comments.length);
        if (bad) return bad;
      } else {
        publicDetails.quantity = comments.length;
      }
      payload.comments = comments.join("\n");
      publicDetails.comments = comments.join("\n");
      return {
        ok: true,
        value: {
          serviceType,
          quantity:
            serviceType === "Custom Comments"
              ? comments.length
              : offer.minQty > 0
                ? offer.minQty
                : comments.length,
          billedQuantity:
            serviceType === "Custom Comments Package" ? 1 : comments.length,
          targetLink,
          providerPayload: payload,
          publicDetails,
        },
      };
    }
    case "Subscriptions": {
      const username = asString(body.username);
      if (!USERNAME.test(username)) {
        return { ok: false, error: "Enter a valid username" };
      }
      const min = asInt(body.min);
      const max = asInt(body.max);
      const posts = asInt(body.posts);
      const delay = asInt(body.delay);
      if (min == null || max == null || min < 1 || max < min) {
        return { ok: false, error: "Enter a valid min and max quantity" };
      }
      if (!inRange(min, offer.minQty, offer.maxQty) || !inRange(max, offer.minQty, offer.maxQty)) {
        return {
          ok: false,
          error: `Min and max must be between ${offer.minQty} and ${offer.maxQty}`,
        };
      }
      if (posts == null || posts < 1 || posts > 1000) {
        return { ok: false, error: "Posts must be between 1 and 1000" };
      }
      if (delay == null || !SUBSCRIPTION_DELAYS.includes(delay as (typeof SUBSCRIPTION_DELAYS)[number])) {
        return { ok: false, error: "Choose a valid delay" };
      }
      payload.username = username;
      payload.min = min;
      payload.max = max;
      payload.posts = posts;
      payload.delay = delay;
      publicDetails.username = username;
      publicDetails.min = min;
      publicDetails.max = max;
      publicDetails.posts = posts;
      publicDetails.delay = delay;
      const oldPosts = body.old_posts == null || body.old_posts === "" ? null : asInt(body.old_posts);
      if (oldPosts != null) {
        if (oldPosts < 0 || oldPosts > 1000) {
          return { ok: false, error: "Old posts must be between 0 and 1000" };
        }
        payload.old_posts = oldPosts;
        publicDetails.old_posts = oldPosts;
      }
      const expiry = asString(body.expiry);
      if (expiry) {
        if (!EXPIRY.test(expiry)) {
          return { ok: false, error: "Expiry must use d/m/yyyy" };
        }
        payload.expiry = expiry;
        publicDetails.expiry = expiry;
      }
      const billed = max * posts;
      publicDetails.quantity = billed;
      return {
        ok: true,
        value: {
          serviceType,
          quantity: max,
          billedQuantity: billed,
          targetLink: username,
          providerPayload: payload,
          publicDetails,
        },
      };
    }
    case "Poll": {
      const quantity = asInt(body.quantity);
      const answer = asInt(body.answer_number);
      if (quantity == null) return { ok: false, error: "Quantity is required" };
      const bad = setQuantity(quantity);
      if (bad) return bad;
      if (answer == null || answer < 1 || answer > 100) {
        return { ok: false, error: "Answer number must be between 1 and 100" };
      }
      payload.answer_number = answer;
      publicDetails.answer_number = answer;
      break;
    }
    case "Comment Likes":
    case "Mentions User Followers": {
      const quantity = asInt(body.quantity);
      if (quantity == null) return { ok: false, error: "Quantity is required" };
      const bad = setQuantity(quantity);
      if (bad) return bad;
      const username = asString(body.username);
      if (!username || username.length > 300) {
        return { ok: false, error: "Username is required" };
      }
      if (serviceType === "Mentions User Followers") {
        const link = requireLink(username.startsWith("http") ? username : body.username);
        if (username.startsWith("http")) {
          if (!link.ok) return link;
          payload.username = link.url;
          publicDetails.username = link.url;
        } else if (!USERNAME.test(username)) {
          return { ok: false, error: "Enter a valid username" };
        } else {
          payload.username = username;
          publicDetails.username = username;
        }
      } else if (!USERNAME.test(username)) {
        return { ok: false, error: "Enter a valid username" };
      } else {
        payload.username = username;
        publicDetails.username = username;
      }
      break;
    }
    case "Mentions":
    case "Mentions Custom List": {
      if (serviceType === "Mentions") {
        const quantity = asInt(body.quantity);
        if (quantity == null) return { ok: false, error: "Quantity is required" };
        const bad = setQuantity(quantity);
        if (bad) return bad;
      } else {
        publicDetails.quantity = offer.minQty > 0 ? offer.minQty : 1;
      }
      const usernames = lines(body.usernames, 500, 64);
      if (!usernames) return { ok: false, error: "Add one username per line" };
      payload.usernames = usernames.join("\n");
      publicDetails.usernames = usernames.join("\n");
      return {
        ok: true,
        value: {
          serviceType,
          quantity:
            serviceType === "Mentions"
              ? Number(payload.quantity)
              : offer.minQty > 0
                ? offer.minQty
                : usernames.length,
          billedQuantity:
            serviceType === "Mentions"
              ? Number(payload.quantity)
              : usernames.length,
          targetLink,
          providerPayload: payload,
          publicDetails,
        },
      };
    }
    case "Mentions Hashtag": {
      const quantity = asInt(body.quantity);
      if (quantity == null) return { ok: false, error: "Quantity is required" };
      const bad = setQuantity(quantity);
      if (bad) return bad;
      const hashtag = asString(body.hashtag);
      if (!HASHTAG.test(hashtag)) {
        return { ok: false, error: "Enter a valid hashtag" };
      }
      payload.hashtag = hashtag.replace(/^#/, "");
      publicDetails.hashtag = String(payload.hashtag);
      break;
    }
    case "Mentions with Hashtags": {
      const quantity = asInt(body.quantity);
      if (quantity == null) return { ok: false, error: "Quantity is required" };
      const bad = setQuantity(quantity);
      if (bad) return bad;
      const hashtags = lines(body.hashtags, 50, 100);
      if (!hashtags) return { ok: false, error: "Add one hashtag per line" };
      payload.hashtags = hashtags.join("\n");
      publicDetails.hashtags = hashtags.join("\n");
      break;
    }
    case "Mentions Media Likers": {
      const quantity = asInt(body.quantity);
      if (quantity == null) return { ok: false, error: "Quantity is required" };
      const bad = setQuantity(quantity);
      if (bad) return bad;
      const media = requireLink(body.media);
      if (!media.ok) return { ok: false, error: "Media link must be a valid public URL" };
      payload.media = media.url;
      publicDetails.media = media.url;
      break;
    }
    case "Invites from Groups": {
      const quantity = asInt(body.quantity);
      if (quantity == null) return { ok: false, error: "Quantity is required" };
      const bad = setQuantity(quantity);
      if (bad) return bad;
      const groups = lines(body.groups, 50, 300);
      if (!groups) return { ok: false, error: "Add one group per line" };
      payload.groups = groups.join("\n");
      publicDetails.groups = groups.join("\n");
      break;
    }
    case "SEO": {
      const quantity = asInt(body.quantity);
      if (quantity == null) return { ok: false, error: "Quantity is required" };
      const bad = setQuantity(quantity);
      if (bad) return bad;
      const keywords = lines(body.keywords, 100, 120);
      if (!keywords) return { ok: false, error: "Add one keyword per line" };
      payload.keywords = keywords.join("\n");
      publicDetails.keywords = keywords.join("\n");
      break;
    }
    case "Web Traffic": {
      const quantity = asInt(body.quantity);
      if (quantity == null) return { ok: false, error: "Quantity is required" };
      const bad = setQuantity(quantity);
      if (bad) return bad;
      const country = asString(body.country);
      const device = asInt(body.device);
      const traffic = asInt(body.type_of_traffic);
      if (!COUNTRY.test(country)) {
        return { ok: false, error: "Enter a country code or country name" };
      }
      if (device == null || device < 1 || device > 5) {
        return { ok: false, error: "Choose a device type" };
      }
      if (traffic == null || traffic < 1 || traffic > 3) {
        return { ok: false, error: "Choose a traffic type" };
      }
      payload.country = country;
      payload.device = device;
      payload.type_of_traffic = traffic;
      publicDetails.country = country;
      publicDetails.device = device;
      publicDetails.type_of_traffic = traffic;
      if (traffic === 1) {
        const keyword = asString(body.google_keyword);
        if (!keyword || keyword.length > 120) {
          return { ok: false, error: "Google keyword is required" };
        }
        payload.google_keyword = keyword;
        publicDetails.google_keyword = keyword;
      }
      if (traffic === 2) {
        const referring = requireLink(body.referring_url);
        if (!referring.ok) {
          return { ok: false, error: "Referring URL must be a valid public URL" };
        }
        payload.referring_url = referring.url;
        publicDetails.referring_url = referring.url;
      }
      const drip = dripFields(body, true);
      if ("error" in drip) return { ok: false, error: drip.error };
      if (drip.runs && drip.interval) {
        payload.runs = drip.runs;
        payload.interval = drip.interval;
        publicDetails.runs = drip.runs;
        publicDetails.interval = drip.interval;
      }
      break;
    }
    default: {
      const _exhaustive: never = serviceType;
      return _exhaustive;
    }
  }

  const quantity =
    typeof payload.quantity === "number"
      ? payload.quantity
      : typeof publicDetails.quantity === "number"
        ? publicDetails.quantity
        : offer.minQty;

  const billed =
    serviceType === "Web Traffic" && typeof payload.runs === "number"
      ? quantity * payload.runs
      : quantity;

  return {
    ok: true,
    value: {
      serviceType,
      quantity,
      billedQuantity: billed,
      targetLink: targetLink || String(publicDetails.username || ""),
      providerPayload: payload,
      publicDetails,
    },
  };
}

export function billedQuantityForPricing(
  serviceType: string,
  quantity: number
): number {
  if (isPackageServiceType(serviceType)) return 1;
  return quantity;
}

export function requiredFields(
  serviceType: string,
  dripfeed?: boolean
): OrderField[] {
  const normalized = normalizeServiceType(serviceType);
  if (!normalized) return ["link", "quantity"];
  return fieldsForServiceType(normalized, { dripfeed });
}

/** Quantity used for a live price preview. Does not require a target link. */
export function previewBilledQuantity(
  offer: OfferOrderMeta,
  body: Record<string, unknown>
): number | null {
  const serviceType = normalizeServiceType(offer.serviceType);
  if (!serviceType) return null;
  switch (serviceType) {
    case "Package":
    case "Custom Comments Package":
      return 1;
    case "Custom Comments": {
      const comments = lines(body.comments, offer.maxQty || 1000, 500);
      return comments?.length ?? null;
    }
    case "Subscriptions": {
      const max = asInt(body.max);
      const posts = asInt(body.posts);
      if (max == null || posts == null || max < 1 || posts < 1) return null;
      return max * posts;
    }
    case "Mentions Custom List": {
      const usernames = lines(body.usernames, 500, 64);
      return usernames?.length ?? (offer.minQty > 0 ? offer.minQty : 1);
    }
    default: {
      const quantity = asInt(body.quantity);
      if (quantity == null) return null;
      const runs = asInt(body.runs);
      if (offer.dripfeed && runs && runs > 1) return quantity * runs;
      return quantity;
    }
  }
}
