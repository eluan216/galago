/** Supported social-engagement service types and the fields each one needs. */

export const SUPPORTED_SERVICE_TYPES = [
  "Default",
  "Package",
  "Custom Comments",
  "Custom Comments Package",
  "Subscriptions",
  "Poll",
  "Comment Likes",
  "Mentions",
  "Mentions Custom List",
  "Mentions User Followers",
  "Mentions Media Likers",
  "Mentions Hashtag",
  "Mentions with Hashtags",
  "Invites from Groups",
  "SEO",
  "Web Traffic",
] as const;

export type SupportedServiceType = (typeof SUPPORTED_SERVICE_TYPES)[number];

export type OrderField =
  | "link"
  | "quantity"
  | "comments"
  | "username"
  | "usernames"
  | "hashtag"
  | "hashtags"
  | "media"
  | "groups"
  | "keywords"
  | "answer_number"
  | "min"
  | "max"
  | "posts"
  | "old_posts"
  | "delay"
  | "expiry"
  | "runs"
  | "interval"
  | "country"
  | "device"
  | "type_of_traffic"
  | "google_keyword"
  | "referring_url";

const TYPE_ALIASES: Record<string, SupportedServiceType> = {
  default: "Default",
  package: "Package",
  // smm24h "Special" services are fixed one-off packages (min = max = 1).
  special: "Package",
  "custom comments": "Custom Comments",
  "custom comments package": "Custom Comments Package",
  subscriptions: "Subscriptions",
  subscription: "Subscriptions",
  poll: "Poll",
  "comment likes": "Comment Likes",
  mentions: "Mentions",
  "mentions custom list": "Mentions Custom List",
  "mentions user followers": "Mentions User Followers",
  "mentions media likers": "Mentions Media Likers",
  "mentions hashtag": "Mentions Hashtag",
  "mentions with hashtags": "Mentions with Hashtags",
  "invites from groups": "Invites from Groups",
  seo: "SEO",
  "web traffic": "Web Traffic",
};

export function normalizeServiceType(
  raw: string | null | undefined
): SupportedServiceType | null {
  const key = (raw || "Default").trim().toLowerCase();
  return TYPE_ALIASES[key] ?? null;
}

export function isSupportedServiceType(
  raw: string | null | undefined
): boolean {
  return normalizeServiceType(raw) != null;
}

export function fieldsForServiceType(
  type: SupportedServiceType,
  options?: { dripfeed?: boolean }
): OrderField[] {
  switch (type) {
    case "Default":
      return options?.dripfeed
        ? ["link", "quantity", "runs", "interval"]
        : ["link", "quantity"];
    case "Package":
      return ["link"];
    case "Custom Comments":
    case "Custom Comments Package":
      return ["link", "comments"];
    case "Subscriptions":
      return ["username", "min", "max", "posts", "delay", "expiry", "old_posts"];
    case "Poll":
      return ["link", "quantity", "answer_number"];
    case "Comment Likes":
      return ["link", "quantity", "username"];
    case "Mentions":
      return ["link", "quantity", "usernames"];
    case "Mentions Custom List":
      return ["link", "usernames"];
    case "Mentions Hashtag":
      return ["link", "quantity", "hashtag"];
    case "Mentions with Hashtags":
      return ["link", "quantity", "hashtags"];
    case "Mentions User Followers":
      return ["link", "quantity", "username"];
    case "Mentions Media Likers":
      return ["link", "quantity", "media"];
    case "Invites from Groups":
      return ["link", "quantity", "groups"];
    case "SEO":
      return ["link", "quantity", "keywords"];
    case "Web Traffic":
      return [
        "link",
        "quantity",
        "country",
        "device",
        "type_of_traffic",
        "google_keyword",
        "referring_url",
        "runs",
        "interval",
      ];
    default: {
      const _exhaustive: never = type;
      return _exhaustive;
    }
  }
}

export function telegramSupportedType(type: SupportedServiceType): boolean {
  return type === "Default" || type === "Package";
}

export const SUBSCRIPTION_DELAYS = [
  0, 5, 10, 15, 20, 30, 40, 50, 60, 90, 120, 150, 180, 210, 240, 270, 300, 360,
  420, 480, 540, 600,
] as const;
