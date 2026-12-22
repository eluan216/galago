import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildOrderMenu,
  defaultPlatformId,
  resolveSelectedPlatform,
} from "../lib/catalog/menu";

const platforms = [
  { id: "apple-music", name: "Apple Music", sort_order: 0, is_active: true },
  { id: "instagram", name: "Instagram", sort_order: 0, is_active: true },
  { id: "tiktok", name: "TikTok", sort_order: 0, is_active: true },
  { id: "legacy-empty", name: "Legacy Empty", sort_order: 0, is_active: true },
  { id: "hidden", name: "Hidden", sort_order: 0, is_active: false },
  { id: "stale-service", name: "Stale Service", sort_order: 0, is_active: true },
];

const services = [
  { id: "s-apple", name: "Plays", platform_id: "apple-music", category: null, action: "plays", is_active: true },
  { id: "s-ig-1", name: "Followers", platform_id: "instagram", category: null, action: "followers", is_active: true },
  { id: "s-ig-2", name: "Likes", platform_id: "instagram", category: null, action: "likes", is_active: true },
  { id: "s-ig-empty", name: "Shares", platform_id: "instagram", category: null, action: "shares", is_active: true },
  { id: "s-tt", name: "Views", platform_id: "tiktok", category: null, action: null, is_active: true },
  { id: "s-legacy", name: "Streams", platform_id: "legacy-empty", category: null, action: "streams", is_active: false },
  { id: "s-hidden", name: "Plays", platform_id: "hidden", category: null, action: "plays", is_active: true },
  { id: "s-stale", name: "Old", platform_id: "stale-service", category: null, action: "likes", is_active: false },
];

const offers = [
  { service_id: "s-apple", is_active: true },
  { service_id: "s-apple", is_active: true },
  { service_id: "s-ig-1", is_active: true },
  { service_id: "s-ig-2", is_active: true },
  { service_id: "s-ig-empty", is_active: false },
  { service_id: "s-tt" },
  { service_id: "s-hidden", is_active: true },
  { service_id: null, is_active: true },
];

test("order menu hides platforms with no active services that have active offers", () => {
  const menu = buildOrderMenu({ platforms, services, offers });
  assert.deepEqual(
    menu.platforms.map((p) => p.id),
    ["apple-music", "instagram", "tiktok"]
  );
});

test("order menu hides services with zero active offers and counts the rest", () => {
  const menu = buildOrderMenu({ platforms, services, offers });
  const ids = menu.services.map((s) => s.id).sort();
  assert.deepEqual(ids, ["s-apple", "s-ig-1", "s-ig-2", "s-tt"]);
  assert.equal(menu.services.find((s) => s.id === "s-apple")?.offerCount, 2);
  assert.equal(menu.services.find((s) => s.id === "s-tt")?.action, "engagement");
});

test("order menu defaults to Instagram, else the first populated platform", () => {
  const menu = buildOrderMenu({ platforms, services, offers });
  assert.equal(menu.defaultPlatformId, "instagram");

  const noInstagram = buildOrderMenu({
    platforms,
    services,
    offers: offers.filter((o) => o.service_id !== "s-ig-1" && o.service_id !== "s-ig-2"),
  });
  assert.deepEqual(
    noInstagram.platforms.map((p) => p.id),
    ["apple-music", "tiktok"]
  );
  assert.equal(noInstagram.defaultPlatformId, "apple-music");
  assert.equal(defaultPlatformId([]), "");
});

test("selected platform is kept while populated and reset when it goes empty", () => {
  const menu = buildOrderMenu({ platforms, services, offers });
  assert.equal(resolveSelectedPlatform("", menu), "instagram");
  assert.equal(resolveSelectedPlatform("tiktok", menu), "tiktok");
  assert.equal(resolveSelectedPlatform("legacy-empty", menu), "instagram");
});

test("New Order page no longer reads offers from the browser", () => {
  const page = readFileSync("app/dashboard/orders/new/page.tsx", "utf8");
  assert.doesNotMatch(page, /offers\(count\)/);
  assert.match(page, /\/api\/catalog\/menu/);
});
