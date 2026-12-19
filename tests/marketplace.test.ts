import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  galagoOrderTotalKobo,
  partialChargeKobo,
  vendorCostKobo,
} from "../lib/marketplace/pricing";
import {
  containsVendorLeak,
  sanitizeCatalogText,
  SERVICE_UNAVAILABLE,
  userFacingErrorMessage,
  userFacingProviderError,
} from "../lib/marketplace/whitelabel";
import { normalizeOrderInput, previewBilledQuantity } from "../lib/marketplace/order-input";
import {
  buildAddPayload,
  chunkIds,
  mapOwletStatus,
} from "../lib/providers/owlet";
import {
  buildCatalogPlan,
  platformNameFor,
  staleOfferCodes,
} from "../lib/providers/owlet-catalog";

test("vendor names never survive catalogue sanitizing or user-facing errors", () => {
  assert.equal(sanitizeCatalogText("Owlet Instagram Followers").includes("Owlet"), false);
  assert.equal(containsVendorLeak("theowlet.com"), true);
  assert.equal(containsVendorLeak("Galago followers"), false);
  assert.equal(userFacingProviderError("Not enough funds"), SERVICE_UNAVAILABLE);
  assert.equal(
    userFacingErrorMessage("Owlet HTTP 502: Not enough funds"),
    SERVICE_UNAVAILABLE
  );
  assert.equal(SERVICE_UNAVAILABLE.toLowerCase().includes("owlet"), false);
});

test("user-facing source files do not mention the fulfilment vendor", () => {
  const files = [
    "app/dashboard/orders/new/page.tsx",
    "app/dashboard/orders/page.tsx",
    "app/api/orders/create/route.ts",
    "app/api/orders/quote/route.ts",
    "app/api/catalog/offers/route.ts",
    "lib/telegram/cards.ts",
  ];
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    assert.equal(
      /owlet|theowlet/i.test(source),
      false,
      `${file} leaked a vendor name`
    );
  }
});

test("NGN rates are not multiplied by FX and every order adds ₦1,000", () => {
  assert.equal(vendorCostKobo({ rateNgn: "6.05", quantity: 1000 }), 605);
  assert.equal(
    galagoOrderTotalKobo({ rateNgn: "6.05", quantity: 1000, profitKobo: 100_000 }),
    100_605
  );
  assert.equal(
    galagoOrderTotalKobo({
      rateNgn: "2500",
      quantity: 1,
      serviceType: "Package",
      profitKobo: 100_000,
    }),
    350_000
  );
  assert.equal(
    galagoOrderTotalKobo({
      rateNgn: "8",
      quantity: 10,
      serviceType: "Custom Comments",
      profitKobo: 100_000,
    }),
    100_008
  );
  assert.equal(
    galagoOrderTotalKobo({
      rateNgn: "10",
      quantity: 40,
      serviceType: "Subscriptions",
      profitKobo: 100_000,
    }),
    100_040
  );
});

test("partial delivery refunds unused vendor cost and keeps the order profit", () => {
  const partial = partialChargeKobo({
    rateNgn: "6.05",
    orderedQty: 1000,
    deliveredQty: 400,
    heldKobo: 100_605,
    profitKobo: 100_000,
  });
  assert.equal(partial.chargeKobo, 100_242);
  assert.equal(partial.refundKobo, 363);
});

test("catalog sync keeps supported engagement types, classifies platforms, and sanitizes names", () => {
  const plan = buildCatalogPlan([
    {
      service: 23138,
      name: "Owlet Telegram Views",
      type: "Default",
      category: "Telegram",
      rate: "6.05",
      min: "100",
      max: "50000",
      refill: true,
      cancel: true,
    },
    {
      service: 2,
      name: "Custom Comments",
      type: "Custom Comments",
      category: "Instagram",
      rate: "8",
      min: "10",
      max: "1500",
    },
    {
      service: 3,
      name: "Shopee Followers",
      type: "Package",
      category: "Shopee",
      rate: "1500",
      min: "1",
      max: "1",
    },
    {
      service: 4,
      name: "Bluesky Likes",
      type: "Default",
      category: "Bluesky Services",
      rate: "12",
      min: "10",
      max: "1000",
    },
  ]);
  assert.equal(plan.offers.length, 4);
  assert.equal(plan.offers.every((offer) => !/owlet/i.test(offer.name)), true);
  assert.equal(plan.offers.find((offer) => offer.provider_code === "23138")?.rate_ngn, 6.05);
  assert.equal(plan.offers.find((offer) => offer.provider_code === "23138")?.refill, true);
  assert.equal(platformNameFor("Shopee"), "Shopee");
  assert.equal(platformNameFor("Bluesky Services"), "Bluesky");
  assert.equal(platformNameFor("Apple Music"), "Apple Music");
  assert.equal(platformNameFor("CoinMarketCap"), "CoinMarketCap");
});

test("stale offer pruning drops codes missing from the live catalogue", () => {
  assert.deepEqual(staleOfferCodes(["1", "2"], ["1", "2", "9", "10"]), ["9", "10"]);
});

test("order validation builds type-specific fulfilment payloads", () => {
  const comments = normalizeOrderInput(
    { serviceType: "Custom Comments", minQty: 2, maxQty: 5 },
    {
      target_link: "https://example.com/p/1",
      comments: "Nice\nGreat",
    }
  );
  assert.equal(comments.ok, true);
  if (comments.ok) {
    assert.equal(comments.value.quantity, 2);
    assert.equal(comments.value.providerPayload.comments, "Nice\nGreat");
  }

  const pack = normalizeOrderInput(
    { serviceType: "Package", minQty: 1, maxQty: 1 },
    { target_link: "https://example.com/p/1" }
  );
  assert.equal(pack.ok, true);
  if (pack.ok) {
    assert.equal(pack.value.providerPayload.quantity, undefined);
    assert.equal(pack.value.billedQuantity, 1);
  }

  const poll = normalizeOrderInput(
    { serviceType: "Poll", minQty: 10, maxQty: 100 },
    {
      target_link: "https://example.com/poll",
      quantity: 20,
      answer_number: 2,
    }
  );
  assert.equal(poll.ok, true);

  const badLink = normalizeOrderInput(
    { serviceType: "Default", minQty: 10, maxQty: 100 },
    { target_link: "http://127.0.0.1/secret", quantity: 10 }
  );
  assert.equal(badLink.ok, false);

  assert.equal(
    previewBilledQuantity(
      { serviceType: "Subscriptions", minQty: 10, maxQty: 100 },
      { max: 20, posts: 3 }
    ),
    60
  );
});

test("dispatch helpers cover refill, cancel, and batch status limits", () => {
  assert.deepEqual(chunkIds(["1", "2", "3"], 2), [["1", "2"], ["3"]]);
  assert.equal(chunkIds(Array.from({ length: 101 }, (_, i) => String(i))).length, 2);
  assert.deepEqual(buildAddPayload(9, { link: "https://example.com", quantity: 10 }), {
    service: 9,
    link: "https://example.com",
    quantity: 10,
  });
  assert.equal(mapOwletStatus("Partial").action, "settle_partial");
  const owlet = readFileSync("lib/providers/owlet.ts", "utf8");
  assert.match(owlet, /action: "refill"/);
  assert.match(owlet, /action: "refill_status"/);
  assert.match(owlet, /action: "cancel"/);
  assert.match(owlet, /orders: chunk.join/);
});

test("pricing migration stores NGN rates, profit settings, and service metadata", () => {
  const sql = readFileSync(
    "supabase/migrations/20261219010000_marketplace_pricing_and_engagement.sql",
    "utf8"
  );
  assert.match(sql, /rate_ngn/);
  assert.match(sql, /order_profit_kobo/);
  assert.match(sql, /service_type/);
  assert.match(sql, /security definer/);
  assert.match(sql, /set search_path = public/);
  assert.match(sql, /grant execute on function public.hold_order/);
});
