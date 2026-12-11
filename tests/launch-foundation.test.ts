import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { featureEsimEnabled, esimPurchasesEnabled } from "../lib/product-flags";
import { parseSupportTicket, supportSubjects } from "../lib/support-ticket";
import { prefersMarkdown } from "../lib/markdown-negotiation";
import { guides } from "../lib/guides";
import { indexableRoutes } from "../lib/public-routes";
import { markdownForPath } from "../lib/agent-markdown";
import { buildLlmsText } from "../lib/llms-text";
import { faqs } from "../components/seo-content";

test("eSIM stays off unless both flags are exactly true", () => {
  const previousPublic = process.env.NEXT_PUBLIC_FEATURE_ESIM;
  const previousServer = process.env.ESIM_ACCESS_PURCHASES_ENABLED;
  try {
    delete process.env.NEXT_PUBLIC_FEATURE_ESIM;
    delete process.env.ESIM_ACCESS_PURCHASES_ENABLED;
    assert.equal(featureEsimEnabled(), false);
    assert.equal(esimPurchasesEnabled(), false);

    process.env.ESIM_ACCESS_PURCHASES_ENABLED = "true";
    assert.equal(esimPurchasesEnabled(), false);

    process.env.NEXT_PUBLIC_FEATURE_ESIM = "TRUE";
    assert.equal(featureEsimEnabled(), false);

    process.env.NEXT_PUBLIC_FEATURE_ESIM = "true";
    process.env.ESIM_ACCESS_PURCHASES_ENABLED = "false";
    assert.equal(featureEsimEnabled(), true);
    assert.equal(esimPurchasesEnabled(), false);

    process.env.ESIM_ACCESS_PURCHASES_ENABLED = "true";
    assert.equal(esimPurchasesEnabled(), true);
  } finally {
    if (previousPublic === undefined) delete process.env.NEXT_PUBLIC_FEATURE_ESIM;
    else process.env.NEXT_PUBLIC_FEATURE_ESIM = previousPublic;
    if (previousServer === undefined) delete process.env.ESIM_ACCESS_PURCHASES_ENABLED;
    else process.env.ESIM_ACCESS_PURCHASES_ENABLED = previousServer;
  }
});

test("support tickets reject empty and unknown subjects", () => {
  const missing = parseSupportTicket({});
  assert.equal(missing.success, false);

  const bad = parseSupportTicket({
    name: "Ada",
    email: "not-an-email",
    subject: "Something else",
    message: "My wallet did not update after Paystack.",
  });
  assert.equal(bad.success, false);

  const good = parseSupportTicket({
    name: "Ada Okonkwo",
    email: "ada@example.com",
    subject: supportSubjects[0],
    message: "Paystack reference GALAGO123 did not credit my wallet.",
    website: "",
  });
  assert.equal(good.success, true);
  if (good.success) {
    assert.equal(good.data.subject, "Wallet funding");
  }
});

test("markdown negotiation prefers text/markdown only when it wins", () => {
  assert.equal(prefersMarkdown(null), false);
  assert.equal(prefersMarkdown("text/html,application/xhtml+xml"), false);
  assert.equal(prefersMarkdown("text/markdown"), true);
  assert.equal(prefersMarkdown("text/markdown, text/html;q=0.1"), true);
  assert.equal(prefersMarkdown("text/html, text/markdown;q=0.2"), false);
  assert.equal(prefersMarkdown("text/html;q=0.5, text/markdown;q=0.9"), true);
});

test("public guides are unique, linked, and present in the sitemap", () => {
  const paths = guides.map((guide) => guide.path);
  assert.equal(new Set(paths).size, paths.length);
  for (const guide of guides) {
    assert.ok(guide.description.length > 40);
    assert.ok(guide.faqs.length >= 3);
    assert.ok(guide.steps && guide.steps.steps.length >= 3);
    assert.ok(guide.sections.length >= 2);
  }
  const indexable = new Set(indexableRoutes().map((route) => route.path));
  for (const path of [
    "/",
    "/about",
    "/contact",
    "/faq",
    "/legal",
    "/hold-and-release",
    "/pay-bills-with-usdt",
    "/airtime-data-bills",
    "/airtime-data-bills/mtn",
    "/airtime-data-bills/airtel",
    "/airtime-data-bills/glo",
    "/airtime-data-bills/9mobile",
    "/airtime-data-bills/electricity",
    "/airtime-data-bills/cable-tv",
  ]) {
    assert.ok(indexable.has(path), path);
    const markdown = markdownForPath(path);
    assert.ok(markdown && markdown.startsWith("# "));
    assert.match(markdown, /\]\(https?:\/\/|\]\(\//);
  }
});

test("llms.txt uses markdown links and the refund guarantee", () => {
  const text = buildLlmsText();
  assert.match(text, /\[How refunds work \(hold and release\)\]\(https?:\/\/[^)]+\/hold-and-release\)/);
  assert.match(text, /\[Pay Nigerian bills with USDT\]\(https?:\/\/[^)]+\/pay-bills-with-usdt\)/);
  assert.match(text, /\[Contact Galago\]\(https?:\/\/[^)]+\/contact\)/);
  assert.match(text, /hold funds until delivery is confirmed/i);
  assert.match(text, /support@galagong\.com/);
  assert.equal(text.includes("](https://galagong.com/legal)") || text.includes("/legal)"), true);
});

test("FAQ covers funding, refunds, fees and support", () => {
  const questions = faqs.map((faq) => faq.question.toLowerCase()).join("\n");
  assert.match(questions, /paystack/);
  assert.match(questions, /usdt/);
  assert.match(questions, /hold and release/);
  assert.match(questions, /fees or markup/);
  assert.match(questions, /support/);
});

test("security migration hardens the flagged functions and adds support tickets", () => {
  const sql = readFileSync(
    "supabase/migrations/20261211143000_security_definer_and_support_tickets.sql",
    "utf8"
  );
  assert.match(sql, /link_telegram_account\(text, text, text, text\)/);
  assert.match(sql, /from public, anon, authenticated/);
  assert.match(sql, /handle_new_user\(\)/);
  assert.match(sql, /set search_path = public/);
  assert.match(sql, /create table if not exists public\.support_tickets/);
  assert.match(sql, /using \(auth\.uid\(\) = user_id\)/);
  assert.match(sql, /revoke all on table public\.support_tickets from public, anon, authenticated/);
});
