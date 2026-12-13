/** Popular platforms lead the picker. Everything else stays alphabetical. */
const POPULAR_PLATFORM_IDS = [
  "instagram",
  "tiktok",
  "youtube",
  "x-twitter",
  "facebook",
  "spotify",
  "telegram",
  "whatsapp",
  "threads",
  "snapchat",
] as const;

const EMOJI_BY_ID: Record<string, string> = {
  instagram: "📸",
  tiktok: "🎵",
  youtube: "▶️",
  "x-twitter": "𝕏",
  twitter: "𝕏",
  x: "𝕏",
  facebook: "📘",
  fb: "📘",
  spotify: "🎧",
  telegram: "✈️",
  tg: "✈️",
  whatsapp: "💬",
  threads: "🧵",
  snapchat: "👻",
  discord: "🎮",
  twitch: "🟣",
  kick: "🟩",
  linkedin: "💼",
  pinterest: "📌",
  reddit: "🟠",
  soundcloud: "☁️",
  clubhouse: "🎙️",
  vimeo: "🎞️",
  dailymotion: "🎬",
  rumble: "📺",
  audiomack: "🎤",
  boomplay: "🎶",
  deezer: "💿",
  tidal: "🌊",
  shazam: "🔍",
  quora: "❓",
  tumblr: "📝",
  "website-seo": "🌐",
};

const NAME_MATCHES: Array<{ needle: string; emoji: string; rank: number }> = [
  { needle: "instagram", emoji: "📸", rank: 0 },
  { needle: "tiktok", emoji: "🎵", rank: 1 },
  { needle: "youtube", emoji: "▶️", rank: 2 },
  { needle: "twitter", emoji: "𝕏", rank: 3 },
  { needle: "facebook", emoji: "📘", rank: 4 },
  { needle: "spotify", emoji: "🎧", rank: 5 },
  { needle: "telegram", emoji: "✈️", rank: 6 },
  { needle: "whatsapp", emoji: "💬", rank: 7 },
  { needle: "threads", emoji: "🧵", rank: 8 },
  { needle: "snapchat", emoji: "👻", rank: 9 },
  { needle: "discord", emoji: "🎮", rank: 20 },
  { needle: "twitch", emoji: "🟣", rank: 21 },
  { needle: "linkedin", emoji: "💼", rank: 22 },
  { needle: "audiomack", emoji: "🎤", rank: 40 },
  { needle: "boomplay", emoji: "🎶", rank: 41 },
  { needle: "deezer", emoji: "💿", rank: 42 },
  { needle: "dailymotion", emoji: "🎬", rank: 43 },
  { needle: "clubhouse", emoji: "🎙️", rank: 44 },
];

function nameMatch(name: string) {
  const lower = name.toLowerCase();
  return NAME_MATCHES.find((entry) => lower.includes(entry.needle)) ?? null;
}

export function platformEmoji(id: string, name: string): string {
  const byId = EMOJI_BY_ID[id.toLowerCase()];
  if (byId) return byId;
  return nameMatch(name)?.emoji ?? "✦";
}

export function platformRank(id: string, name: string): number {
  const index = POPULAR_PLATFORM_IDS.indexOf(
    id.toLowerCase() as (typeof POPULAR_PLATFORM_IDS)[number]
  );
  if (index >= 0) return index;
  const matched = nameMatch(name);
  if (matched && matched.rank < 20) return matched.rank;
  return 1000;
}

export function sortPlatforms<T extends { id: string; name: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const rank = platformRank(a.id, a.name) - platformRank(b.id, b.name);
    if (rank !== 0) return rank;
    return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
  });
}

export function platformButtonLabel(id: string, name: string): string {
  return `${platformEmoji(id, name)} ${name}`.trim();
}
