import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  christmasSeasonYear,
  holidayBannerStorageKey,
  holidayThemeBootScript,
  isChristmasDateWindow,
  isChristmasThemeActive,
  normalizeHolidayThemeEnv,
  readHolidayBannerDismissed,
  writeHolidayBannerDismissed,
} from "../lib/holiday-theme";

test("Christmas date window runs from Dec 15 through Jan 2 UTC inclusive", () => {
  assert.equal(isChristmasDateWindow(new Date("2026-12-14T23:59:59.000Z")), false);
  assert.equal(isChristmasDateWindow(new Date("2026-12-15T00:00:00.000Z")), true);
  assert.equal(isChristmasDateWindow(new Date("2026-12-25T12:00:00.000Z")), true);
  assert.equal(isChristmasDateWindow(new Date("2026-12-31T23:59:59.000Z")), true);
  assert.equal(isChristmasDateWindow(new Date("2027-01-01T00:00:00.000Z")), true);
  assert.equal(isChristmasDateWindow(new Date("2027-01-02T23:59:59.000Z")), true);
  assert.equal(isChristmasDateWindow(new Date("2027-01-03T00:00:00.000Z")), false);
  assert.equal(isChristmasDateWindow(new Date("2026-07-04T00:00:00.000Z")), false);
});

test("holiday theme env override accepts christmas, off, and auto", () => {
  assert.equal(normalizeHolidayThemeEnv("christmas"), "christmas");
  assert.equal(normalizeHolidayThemeEnv(" CHRISTMAS "), "christmas");
  assert.equal(normalizeHolidayThemeEnv("off"), "off");
  assert.equal(normalizeHolidayThemeEnv("OFF"), "off");
  assert.equal(normalizeHolidayThemeEnv("auto"), "auto");
  assert.equal(normalizeHolidayThemeEnv(""), "auto");
  assert.equal(normalizeHolidayThemeEnv(undefined), "auto");
  assert.equal(normalizeHolidayThemeEnv("halloween"), "auto");
});

test("Christmas theme follows the date window unless env overrides it", () => {
  const christmasDay = new Date("2026-12-25T08:00:00.000Z");
  const summerDay = new Date("2026-07-04T08:00:00.000Z");

  assert.equal(isChristmasThemeActive(christmasDay, undefined), true);
  assert.equal(isChristmasThemeActive(summerDay, undefined), false);
  assert.equal(isChristmasThemeActive(summerDay, "christmas"), true);
  assert.equal(isChristmasThemeActive(christmasDay, "off"), false);
  assert.equal(isChristmasThemeActive(christmasDay, "auto"), true);
  assert.equal(isChristmasThemeActive(summerDay, "auto"), false);
});

test("holiday banner dismissal is scoped to the Christmas season year", () => {
  assert.equal(christmasSeasonYear(new Date("2026-12-20T00:00:00.000Z")), 2026);
  assert.equal(christmasSeasonYear(new Date("2027-01-02T00:00:00.000Z")), 2026);
  assert.equal(christmasSeasonYear(new Date("2027-01-03T00:00:00.000Z")), 2027);
  assert.equal(
    holidayBannerStorageKey(new Date("2027-01-01T00:00:00.000Z")),
    "galago-christmas-banner-dismissed:2026"
  );

  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
  const season = new Date("2026-12-25T00:00:00.000Z");

  assert.equal(readHolidayBannerDismissed(storage, season), false);
  writeHolidayBannerDismissed(storage, season);
  assert.equal(readHolidayBannerDismissed(storage, season), true);
  assert.equal(
    readHolidayBannerDismissed(storage, new Date("2027-12-25T00:00:00.000Z")),
    false
  );
});

test("holiday overlays ignore pointer events and honor reduced motion", () => {
  const css = readFileSync(new URL("../app/holiday.css", import.meta.url), "utf8");
  const chrome = readFileSync(
    new URL("../components/HolidayChrome.tsx", import.meta.url),
    "utf8"
  );

  assert.match(css, /pointer-events:\s*none/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /z-index:\s*0/);
  assert.doesNotMatch(css, /holiday-lights/);
  assert.match(
    css,
    /html\[data-holiday-theme="christmas"\] \.holiday-snow,\s*\n\s*\.holiday-snow \{\s*\n\s*display:\s*none;/
  );
  assert.match(chrome, /className="holiday-snow"/);
  assert.match(chrome, /aria-hidden="true"/);
  assert.doesNotMatch(chrome, /holiday-lights/);

  const boot = holidayThemeBootScript("off");
  assert.match(boot, /data-holiday-theme/);
  assert.match(boot, /"off"/);
});
