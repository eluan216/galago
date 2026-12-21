import assert from "node:assert/strict";
import test from "node:test";
import {
  offerOrderTotalKobo,
  offerStartingTotalKobo,
  offerUsdPricing,
  priceUsdOrder,
  providerCostUsd,
  smmMarkupPercent,
  smmMinProfitUsd,
  startingUsdOrderPrice,
} from "../lib/marketplace/pricing";
import {
  clearFxCache,
  fixedUsdNgnRate,
  getUsdNgnRate,
} from "../lib/marketplace/fx";
import {
  activeProviderId,
  isOwletEnabled,
  providerUsesUsdRates,
} from "../lib/providers/owlet";
import { buildCatalogPlan } from "../lib/providers/owlet-catalog";
import { normalizeServiceType } from "../lib/marketplace/service-types";
import {
  containsVendorLeak,
  sanitizeCatalogText,
  userFacingErrorMessage,
  SERVICE_UNAVAILABLE,
} from "../lib/marketplace/whitelabel";
import { evaluateProviderBalance } from "../lib/ops/provider-balance";

const FX = 1600;
const base = { markupPercent: 35, minProfitUsd: 0.25, fxRate: FX };

test("markup and minimum profit defaults are 35% and $0.25", () => {
  assert.equal(smmMarkupPercent({}), 35);
  assert.equal(smmMinProfitUsd({}), 0.25);
  assert.equal(smmMarkupPercent({ SMM_MARKUP_PERCENT: "40" }), 40);
  assert.equal(smmMinProfitUsd({ SMM_MIN_PROFIT_USD: "0.5" }), 0.5);
  assert.equal(smmMarkupPercent({ SMM_MARKUP_PERCENT: "-1" }), 35);
});

test("cheap order hits the $0.25 minimum profit floor", () => {
  // $0.0084 / 1k, 100 units → provider cost $0.00084; 35% = $0.000294 → floor.
  const p = priceUsdOrder({ rateUsd: "0.0084", billedQuantity: 100, ...base });
  assert.ok(p);
  assert.equal(p.providerCostUsd, 0.00084);
  assert.equal(p.profitUsd, 0.25);
  assert.equal(p.totalUsd, 0.25084);
  assert.equal(p.totalNgn, 402); // ceil(0.25084 * 1600 = 401.344)
  assert.equal(p.totalKobo, 40_200);
});

test("mid order scales at 35% once 35% exceeds the floor", () => {
  // $2.50 / 1k, 1,000 units → cost $2.50, profit $0.875.
  const p = priceUsdOrder({ rateUsd: 2.5, billedQuantity: 1000, ...base });
  assert.ok(p);
  assert.equal(p.providerCostUsd, 2.5);
  assert.equal(p.profitUsd, 0.875);
  assert.equal(p.totalUsd, 3.375);
  assert.equal(p.totalNgn, 5400);
  // Floor boundary: cost $0.714286 → 35% = $0.25.
  const edge = priceUsdOrder({ rateUsd: 0.714286, billedQuantity: 1000, ...base });
  assert.ok(edge);
  assert.ok(Math.abs(edge.profitUsd - 0.25) < 1e-6);
});

test("package options charge the flat USD package price once", () => {
  const p = priceUsdOrder({
    rateUsd: "17.67",
    billedQuantity: 1,
    serviceType: "Package",
    ...base,
  });
  assert.ok(p);
  assert.equal(p.providerCostUsd, 17.67);
  assert.equal(p.profitUsd, 6.1845);
  assert.equal(p.totalUsd, 23.8545);
  assert.equal(p.totalNgn, 38_168); // ceil(38167.2)
  const comments = priceUsdOrder({
    rateUsd: "17.67",
    billedQuantity: 40,
    serviceType: "Custom Comments Package",
    ...base,
  });
  assert.equal(comments?.totalNgn, 38_168);
  const start = startingUsdOrderPrice({
    rateUsd: "17.67",
    minQty: 1,
    serviceType: "Package",
    ...base,
  });
  assert.equal(start?.totalNgn, 38_168);
});

test("every smm24h option prices its real chargeable quantity", () => {
  // Drip-feed: runs * quantity.
  assert.equal(
    providerCostUsd({ rateUsd: 1, billedQuantity: 500 * 4 }),
    2
  );
  // Subscriptions: posts * max.
  assert.equal(providerCostUsd({ rateUsd: 3, billedQuantity: 10 * 200 }), 6);
  // Custom comments: one per line.
  assert.equal(providerCostUsd({ rateUsd: 8, billedQuantity: 25 }), 0.2);
  for (const type of [
    "Poll",
    "Comment Likes",
    "Mentions",
    "Mentions Custom List",
    "Mentions Hashtag",
    "Mentions with Hashtags",
    "Mentions User Followers",
    "Mentions Media Likers",
    "Invites from Groups",
    "SEO",
    "Web Traffic",
  ]) {
    assert.equal(
      providerCostUsd({ rateUsd: 2, billedQuantity: 3000, serviceType: type }),
      6,
      type
    );
  }
  assert.equal(normalizeServiceType("Special"), "Package");
});

test("offer rows use the USD snapshot when rate_usd is present, legacy otherwise", () => {
  const usdOffer = {
    rate_ngn: 5.4,
    rate_usd: "2.5",
    service_type: "Default",
    min_qty: 100,
    metadata: {
      pricing: {
        model: "usd_markup_v1",
        providerRateUsd: 2.5,
        markupPercent: 35,
        minProfitUsd: 0.25,
        fxRate: FX,
      },
    },
  };
  assert.equal(offerUsdPricing(usdOffer)?.fxRate, FX);
  assert.equal(offerOrderTotalKobo(usdOffer, 1000), 540_000);
  assert.equal(offerStartingTotalKobo(usdOffer), 80_000); // 100 units → floor
  const legacy = { rate_ngn: "6.05", service_type: "Default", min_qty: 100 };
  assert.equal(offerUsdPricing(legacy), null);
  assert.equal(offerOrderTotalKobo(legacy, 1000), 100_605);
});

test("USD catalog sync stores provider USD, customer USD and customer NGN rates", () => {
  const plan = buildCatalogPlan(
    [
      {
        service: 12722,
        name: "Instagram Views",
        type: "Default",
        category: "Instagram",
        rate: "0.0084",
        min: "100",
        max: "100000",
      },
      {
        service: 10396,
        name: "Instagram 20 to 25 Comments",
        type: "Package",
        category: "Instagram",
        rate: "17.67",
        min: "1",
        max: "1",
      },
    ],
    base
  );
  const views = plan.offers.find((o) => o.provider_code === "12722");
  assert.ok(views);
  assert.equal(views.rate_usd, 0.0084);
  assert.equal(views.metadata.provider_rate_usd, 0.0084);
  assert.equal(views.metadata.customer_rate_usd, 0.01134);
  assert.equal(views.rate_ngn, 18.144);
  const pkg = plan.offers.find((o) => o.provider_code === "10396");
  assert.equal(pkg?.service_type, "Package");
  assert.equal(pkg?.rate_usd, 17.67);

  const legacy = buildCatalogPlan([
    {
      service: 1,
      name: "Instagram Views",
      type: "Default",
      category: "Instagram",
      rate: "6.05",
      min: "100",
      max: "100000",
    },
  ]);
  assert.equal(legacy.offers[0]?.rate_ngn, 6.05);
  assert.equal(legacy.offers[0]?.rate_usd, undefined);
});

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("USD→NGN uses the live rate plus buffer, cached for an hour", async () => {
  clearFxCache();
  let calls = 0;
  const fetchImpl = (async () => {
    calls += 1;
    return jsonResponse({ result: "success", rates: { NGN: 1500 } });
  }) as typeof fetch;
  const env = {};
  const a = await getUsdNgnRate({ env, fetchImpl, now: 1_000_000 });
  assert.equal(a.source, "live");
  assert.equal(a.marketRate, 1500);
  assert.equal(a.rate, 1530);
  await getUsdNgnRate({ env, fetchImpl, now: 1_000_000 + 30 * 60_000 });
  assert.equal(calls, 1);
  await getUsdNgnRate({ env, fetchImpl, now: 1_000_000 + 61 * 60_000 });
  assert.equal(calls, 2);
  clearFxCache();
});

test("USD→NGN falls back to the fixed rate when live FX fails or is disabled", async () => {
  clearFxCache();
  const failing = (async () => {
    throw new Error("offline");
  }) as typeof fetch;
  const a = await getUsdNgnRate({ env: {}, fetchImpl: failing });
  assert.equal(a.source, "fixed");
  assert.equal(a.rate, 1600);
  const b = await getUsdNgnRate({
    env: { USDT_NGN_RATE: "1550" },
    fetchImpl: failing,
  });
  assert.equal(b.rate, 1550);
  let called = false;
  const spy = (async () => {
    called = true;
    return jsonResponse({ rates: { NGN: 1500 } });
  }) as typeof fetch;
  const c = await getUsdNgnRate({
    env: { SMM_USE_FIXED_FX: "true", SMM_USD_NGN_RATE: "1700", USDT_NGN_RATE: "1550" },
    fetchImpl: spy,
  });
  assert.equal(c.rate, 1700);
  assert.equal(called, false);
  assert.equal(fixedUsdNgnRate({ SMM_USD_NGN_RATE: "abc" }), 1600);
  const bad = (async () => jsonResponse({ result: "error" })) as typeof fetch;
  assert.equal((await getUsdNgnRate({ env: {}, fetchImpl: bad })).source, "fixed");
  clearFxCache();
});

test("provider config prefers SMM24H_* and falls back to legacy OWLET_*", () => {
  const keys = [
    "SMM24H_API_KEY",
    "SMM24H_API_URL",
    "SMM24H_ENABLED",
    "OWLET_API_KEY",
    "OWLET_API_URL",
    "OWLET_ENABLED",
  ];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  try {
    for (const k of keys) delete process.env[k];
    process.env.OWLET_API_KEY = "legacy";
    process.env.OWLET_ENABLED = "true";
    assert.equal(isOwletEnabled(), true);
    assert.equal(providerUsesUsdRates(), false);
    assert.equal(activeProviderId(), "owlet");

    process.env.SMM24H_API_KEY = "new";
    assert.equal(providerUsesUsdRates(), true);
    assert.equal(activeProviderId(), "smm24h");
    assert.equal(isOwletEnabled(), true);

    process.env.SMM24H_ENABLED = "false";
    assert.equal(isOwletEnabled(), false);
  } finally {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
});

test("smm24h is scrubbed from catalogue text and user-facing errors", () => {
  assert.equal(containsVendorLeak("smm24h.com"), true);
  assert.equal(containsVendorLeak("SMM24H followers"), true);
  assert.equal(/smm/i.test(sanitizeCatalogText("smm24h.com Instagram Likes")), false);
  assert.equal(
    userFacingErrorMessage("smm24h HTTP 502"),
    SERVICE_UNAVAILABLE
  );
});

test("USD provider balances convert to NGN before the alert check", () => {
  const low = evaluateProviderBalance({
    balance: 2,
    currency: "USD",
    fxRate: 1600,
    thresholdNgn: 5000,
  });
  assert.equal(low.balanceNgn, 3200);
  assert.equal(low.low, true);
  const ok = evaluateProviderBalance({
    balance: 12.34,
    currency: "USD",
    fxRate: 1600,
    thresholdNgn: 5000,
  });
  assert.equal(ok.balanceNgn, 19744);
  assert.equal(ok.low, false);
  const usdThreshold = evaluateProviderBalance({
    balance: 12.34,
    currency: "USD",
    fxRate: 1600,
    thresholdNgn: 5000,
    thresholdUsd: 20,
  });
  assert.equal(usdThreshold.low, true);
  const ngn = evaluateProviderBalance({
    balance: 25000,
    currency: "NGN",
    fxRate: 1600,
    thresholdNgn: 5000,
  });
  assert.equal(ngn.low, false);
});
