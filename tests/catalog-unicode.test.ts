import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildCatalogPlan,
  offerLabel,
  safeTruncate,
} from "../lib/providers/owlet-catalog";

function hasLoneSurrogate(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      i += 1;
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) return true;
  }
  return false;
}

test("safeTruncate keeps flag emojis and astral characters intact at the boundary", () => {
  const flags = "🇫🇷🇧🇪";
  const astral = "😀";
  // 57 BMP chars leaves a regional-indicator pair sitting across UTF-16 index 60.
  const paddedFlags = `${"n".repeat(57)}${flags}${"x".repeat(80)}`;
  const paddedAstral = `${"a".repeat(59)}${astral}${"b".repeat(20)}`;

  assert.equal(hasLoneSurrogate(paddedFlags.slice(0, 60)), true);
  assert.equal(hasLoneSurrogate(paddedAstral.slice(0, 60)), true);

  const flagCut = safeTruncate(paddedFlags, 60);
  const astralCut = safeTruncate(paddedAstral, 60);
  const exactFlags = safeTruncate(`${"n".repeat(56)}${flags}`, 60);

  assert.equal(hasLoneSurrogate(flagCut), false);
  assert.equal(hasLoneSurrogate(astralCut), false);
  assert.equal(hasLoneSurrogate(exactFlags), false);
  assert.equal(Array.from(flagCut).length, 60);
  assert.equal(Array.from(astralCut).length, 60);
  assert.equal(astralCut.endsWith(astral), true);
  assert.equal(exactFlags.endsWith(flags), true);
  assert.equal(flagCut.includes("🇫🇷"), true);
});

test("safeTruncate strips lone UTF-16 surrogates before slicing", () => {
  const dirty = `Medicine French \uD83C🇫🇷\uDC47 leftover`;
  const cleaned = safeTruncate(dirty, 40);
  assert.equal(hasLoneSurrogate(cleaned), false);
  assert.equal(cleaned.includes("🇫🇷"), true);
  assert.equal(cleaned.includes("\uD83C\uDDEB"), true);
});

test("offerLabel fallback never emits a split flag emoji", () => {
  const rawName = `Medicine French ${"n".repeat(41)}🇫🇷🇧🇪 leftover title`;
  assert.equal(hasLoneSurrogate(rawName.slice(0, 60)), true);
  const label = offerLabel(rawName, "Other", "Default");
  assert.equal(hasLoneSurrogate(label), false);
  assert.match(label, /Medicine French/);
  assert.equal(label.includes("🇫🇷") || !label.includes("\uD83C"), true);
});

test("catalog plan offer names stay surrogate-safe when labels include flags", () => {
  const plan = buildCatalogPlan([
    {
      service: 35001,
      name: `Medicine French ${"n".repeat(41)}🇫🇷🇧🇪 leftover title`,
      type: "Default",
      category: "Other 🇫🇷",
      rate: "12",
      min: "10",
      max: "1000",
    },
    {
      service: 35002,
      name: `Medicine French ${"n".repeat(41)}🇫🇷🇧🇪 leftover extra`,
      type: "Default",
      category: "Other 🇧🇪",
      rate: "13",
      min: "10",
      max: "1000",
    },
  ]);

  assert.equal(plan.offers.length, 2);
  for (const offer of plan.offers) {
    assert.equal(hasLoneSurrogate(offer.name), false, offer.name);
  }
  for (const platform of plan.platforms) {
    assert.equal(hasLoneSurrogate(platform.name), false, platform.name);
  }
  for (const service of plan.services) {
    assert.equal(hasLoneSurrogate(service.name), false, service.name);
    assert.equal(hasLoneSurrogate(service.category), false, service.category);
  }
});

test("user-facing order queries never select metadata or star from orders", () => {
  const files = [
    "app/dashboard/page.tsx",
    "app/dashboard/orders/page.tsx",
  ];
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    assert.match(source, /\.from\("orders"\)/);
    assert.doesNotMatch(source, /\.from\("orders"\)[\s\S]{0,200}\.select\(\s*["'`]\*/);
    assert.doesNotMatch(
      source,
      /\.from\("orders"\)[\s\S]{0,240}metadata/
    );
  }
});

test("orders metadata lockdown migration pins search_path and column grants", () => {
  const sql = readFileSync(
    "supabase/migrations/20261219020000_lock_orders_metadata_and_search_path.sql",
    "utf8"
  );
  assert.match(
    sql,
    /alter function public\.galago_vendor_cost_kobo\(numeric, integer, text\)\s+set search_path = public/i
  );
  assert.match(
    sql,
    /revoke select on table public\.orders from public, anon, authenticated/i
  );
  assert.match(sql, /grant select \(/i);
  assert.match(sql, /on table public\.orders to authenticated/i);
  assert.doesNotMatch(
    sql,
    /grant select \([^)]*metadata[^)]*\) on table public\.orders to authenticated/i
  );
});
