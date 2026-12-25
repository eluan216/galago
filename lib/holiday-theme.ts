/**
 * Seasonal holiday theme.
 * Christmas is active from Dec 15 through Jan 2 (UTC, inclusive) unless
 * NEXT_PUBLIC_HOLIDAY_THEME overrides it.
 *
 * Accepted env values:
 * - "christmas" — force on
 * - "off" — force off
 * - unset / "" / "auto" — follow the date window
 */

export const HOLIDAY_BANNER_DISMISS_PREFIX = "galago-christmas-banner-dismissed:";

export type HolidayThemeMode = "christmas" | "off" | "auto";

export function normalizeHolidayThemeEnv(
  value: string | undefined | null
): HolidayThemeMode {
  const normalized = (value ?? "").trim().toLowerCase();
  switch (normalized) {
    case "christmas":
      return "christmas";
    case "off":
      return "off";
    case "auto":
    case "":
      return "auto";
    default:
      return "auto";
  }
}

export function isChristmasDateWindow(now: Date): boolean {
  const month = now.getUTCMonth();
  const day = now.getUTCDate();
  if (month === 11 && day >= 15) return true;
  if (month === 0 && day <= 2) return true;
  return false;
}

export function isChristmasThemeActive(
  now: Date = new Date(),
  envValue: string | undefined | null = process.env.NEXT_PUBLIC_HOLIDAY_THEME
): boolean {
  const mode = normalizeHolidayThemeEnv(envValue);
  switch (mode) {
    case "christmas":
      return true;
    case "off":
      return false;
    case "auto":
      return isChristmasDateWindow(now);
    default: {
      const exhaustive: never = mode;
      return exhaustive;
    }
  }
}

/** Jan 1–2 belong to the previous December season. */
export function christmasSeasonYear(now: Date): number {
  const year = now.getUTCFullYear();
  return now.getUTCMonth() === 0 && now.getUTCDate() <= 2 ? year - 1 : year;
}

export function holidayBannerStorageKey(now: Date = new Date()): string {
  return `${HOLIDAY_BANNER_DISMISS_PREFIX}${christmasSeasonYear(now)}`;
}

type ReadableStorage = Pick<Storage, "getItem">;
type WritableStorage = Pick<Storage, "setItem">;

export function readHolidayBannerDismissed(
  storage: ReadableStorage | null | undefined,
  now: Date = new Date()
): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(holidayBannerStorageKey(now)) === "1";
  } catch {
    return false;
  }
}

export function writeHolidayBannerDismissed(
  storage: WritableStorage | null | undefined,
  now: Date = new Date()
): void {
  if (!storage) return;
  try {
    storage.setItem(holidayBannerStorageKey(now), "1");
  } catch {
    // Private mode and blocked storage should not break the page.
  }
}

/**
 * Runs before first paint so statically rendered pages still follow the
 * visitor's current UTC date. NEXT_PUBLIC_HOLIDAY_THEME is inlined at build.
 */
export function holidayThemeBootScript(
  envValue: string | undefined | null = process.env.NEXT_PUBLIC_HOLIDAY_THEME
): string {
  const env = JSON.stringify(envValue ?? "");
  return (
    "(function(){try{var e=" +
    env +
    ";var m=String(e||\"\").trim().toLowerCase();var on=false;" +
    "if(m===\"christmas\")on=true;else if(m!==\"off\"){" +
    "var d=new Date();var mo=d.getUTCMonth();var day=d.getUTCDate();" +
    "on=(mo===11&&day>=15)||(mo===0&&day<=2);}" +
    "var r=document.documentElement;" +
    "if(on)r.setAttribute(\"data-holiday-theme\",\"christmas\");" +
    "else r.removeAttribute(\"data-holiday-theme\");}catch(err){}})();"
  );
}
