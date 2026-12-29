import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import robots from "../app/robots";
import sitemap from "../app/sitemap";
import { siteUrl } from "../components/seo-content";

const noindexPattern = /index:\s*false/;

function collectNoindexPaths(dir: string, urlPath: string, found: string[]) {
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      collectNoindexPaths(fullPath, `${urlPath}/${entry.name}`, found);
      continue;
    }
    if (entry.name !== "layout.tsx" && entry.name !== "page.tsx") continue;
    const source = readFileSync(fullPath, "utf8");
    if (noindexPattern.test(source)) {
      found.push(urlPath || "/");
    }
  }
}

function sitemapPathnames(): string[] {
  return sitemap().map((entry) => {
    const pathname = new URL(entry.url).pathname;
    return pathname === "" ? "/" : pathname.replace(/\/$/, "") || "/";
  });
}

function asList(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

test("sitemap lists only the public indexable pages", () => {
  assert.deepEqual(sitemapPathnames(), ["/", "/auth/signup", "/legal"]);
  assert.equal(
    sitemap().every((entry) => entry.url.startsWith(siteUrl)),
    true
  );
});

test("noindex pages are omitted from the sitemap", () => {
  const noindexPaths: string[] = [];
  collectNoindexPaths("app", "", noindexPaths);
  assert.ok(noindexPaths.includes("/auth/signin"));

  const listed = new Set(sitemapPathnames());
  for (const path of noindexPaths) {
    assert.equal(
      listed.has(path),
      false,
      `${path} is noindex and must not appear in the sitemap`
    );
  }
});

test("robots.txt does not allow-list or disallow the noindex sign-in page", () => {
  const rules = robots().rules;
  const groups = Array.isArray(rules) ? rules : [rules];

  for (const group of groups) {
    const allow = asList(group.allow);
    const disallow = asList(group.disallow);
    assert.equal(allow.includes("/auth/signin"), false);
    assert.equal(disallow.includes("/auth/signin"), false);
  }
});

test("sign-in page stays noindex", () => {
  const layout = readFileSync("app/auth/signin/layout.tsx", "utf8");
  assert.match(layout, /robots:\s*\{\s*index:\s*false,\s*follow:\s*false\s*\}/);
});
