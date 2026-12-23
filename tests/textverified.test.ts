import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  cancelVerification,
  clearAuthTokenCache,
  clearLocalMockStore,
  computeWebhookSignature,
  createVerification,
  extractOtpCode,
  getBearerToken,
  getVerification,
  isLocalMockFallback,
  isTextVerifiedMockMode,
  listServices,
  listSms,
  reportVerification,
  shouldRefundVerification,
  TextVerifiedError,
  verifyWebhookSignature,
} from "../lib/textverified";
import {
  maxProviderPriceUsd,
  priceVerificationUsd,
} from "../lib/verification-pricing";
import { featureVerificationsEnabled } from "../lib/product-flags";

describe("TextVerified pricing (USD -> NGN)", () => {
  const fixedFx = {
    rate: 1600,
    marketRate: 1600,
    source: "fixed" as const,
    bufferPercent: 0,
  };

  it("applies minimum USD profit floor for low-cost services", () => {
    // $0.50 * 25% = $0.125 < $0.25 min profit -> customerUsd = $0.75
    const quote = priceVerificationUsd(0.5, fixedFx, {});
    assert.ok(quote);
    assert.equal(quote.providerCostUsd, 0.5);
    assert.equal(quote.customerUsd, 0.75);
    assert.equal(quote.profitUsd, 0.25);
    // $0.75 * 1600 NGN = 1200 NGN = 120_000 kobo
    assert.equal(quote.chargeKobo, 120_000);
    assert.equal(quote.chargeNgn, 1200);
  });

  it("applies percentage markup when above minimum profit floor", () => {
    // $2.00 * 25% = $0.50 > $0.25 -> customerUsd = $2.50
    const quote = priceVerificationUsd(2.0, fixedFx, {});
    assert.ok(quote);
    assert.equal(quote.customerUsd, 2.5);
    assert.equal(quote.chargeKobo, 400_000);
  });

  it("respects custom VERIFICATION_MARKUP_PERCENT and VERIFICATION_MIN_PROFIT_USD", () => {
    const quote = priceVerificationUsd(1.0, fixedFx, {
      VERIFICATION_MARKUP_PERCENT: "40",
      VERIFICATION_MIN_PROFIT_USD: "0.10",
    });
    assert.ok(quote);
    assert.equal(quote.customerUsd, 1.4);
    assert.equal(quote.chargeKobo, 224_000);
  });

  it("rejects invalid provider costs and computes maxPrice cleanly", () => {
    assert.equal(priceVerificationUsd(0, fixedFx, {}), null);
    assert.equal(priceVerificationUsd(-1, fixedFx, {}), null);
    assert.equal(maxProviderPriceUsd(0.75), 0.75);
  });
});

describe("TextVerified auth token caching", () => {
  beforeEach(() => {
    clearAuthTokenCache();
  });

  it("caches bearer token from POST /api/pub/v2/auth and refreshes after expiry", async () => {
    let authCalls = 0;
    let fakeNow = 1_700_000_000_000;

    const fakeFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      assert.equal(url, "https://www.textverified.com/api/pub/v2/auth");
      assert.equal(init?.method, "POST");
      const headers = new Headers(init?.headers);
      assert.equal(headers.get("X-API-USERNAME"), "ops@galagong.com");
      assert.equal(headers.get("X-API-KEY"), "tv_key_123456");

      authCalls++;
      return new Response(
        JSON.stringify({
          token: `eyJ_token_${authCalls}`,
          expiresIn: 900,
          expiresAt: new Date(fakeNow + 900_000).toISOString(),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const env = {
      TEXTVERIFIED_API_USERNAME: "ops@galagong.com",
      TEXTVERIFIED_API_KEY: "tv_key_123456",
    };

    const t1 = await getBearerToken({ env, fetchImpl: fakeFetch, now: () => fakeNow });
    const t2 = await getBearerToken({ env, fetchImpl: fakeFetch, now: () => fakeNow + 30_000 });
    assert.equal(t1, "eyJ_token_1");
    assert.equal(t2, "eyJ_token_1");
    assert.equal(authCalls, 1);

    // Advance past refresh margin (within 60s of expiry)
    fakeNow += 850_000;
    const t3 = await getBearerToken({ env, fetchImpl: fakeFetch, now: () => fakeNow });
    assert.equal(t3, "eyJ_token_2");
    assert.equal(authCalls, 2);
  });
});

describe("TextVerified webhook HMAC-SHA512 validation", () => {
  const secret = "whsec_test_galago_secret_987654321";
  const body = JSON.stringify({
    id: "evt_01",
    event: "v2.sms.received",
    attempt: 1,
    idempotencyKey: "idem_01",
    occurredAt: "2026-12-23T12:00:00Z",
    data: {
      reservationId: "ver_123",
      from: "Instagram",
      to: "+12125550199",
      smsContent: "Your Instagram code is 482910",
      parsedCode: "482910",
      encrypted: false,
      createdAt: "2026-12-23T12:00:00Z",
    },
  });

  it("accepts a valid HMAC-SHA512=<base64> signature", () => {
    const sig = computeWebhookSignature(body, secret);
    assert.ok(sig.startsWith("HMAC-SHA512="));
    assert.equal(verifyWebhookSignature(body, sig, secret), true);
  });

  it("rejects tampered body, wrong secret, missing prefix, or missing header", () => {
    const sig = computeWebhookSignature(body, secret);
    assert.equal(verifyWebhookSignature(body + " ", sig, secret), false);
    assert.equal(verifyWebhookSignature(body, sig, "whsec_wrong"), false);
    assert.equal(verifyWebhookSignature(body, sig.replace("HMAC-SHA512=", ""), secret), false);
    assert.equal(verifyWebhookSignature(body, null, secret), false);
    assert.equal(verifyWebhookSignature(body, sig, ""), false);
  });

  it("extracts OTP code from parsedCode or smsContent fallback", () => {
    assert.equal(extractOtpCode("482910", "ignored"), "482910");
    assert.equal(extractOtpCode(null, "Use code 918273 to sign in"), "918273");
    assert.equal(extractOtpCode(null, "No digits here"), null);
  });
});

describe("TextVerified mock-mode lifecycle & neverRefundable policy", () => {
  const mockEnv = { TEXTVERIFIED_MOCK_MODE: "true" };

  beforeEach(() => {
    clearLocalMockStore();
  });

  it("defaults to local mock fallback when credentials are unset", () => {
    assert.equal(isTextVerifiedMockMode({}), true);
    assert.equal(isLocalMockFallback({}), true);
    assert.equal(
      isTextVerifiedMockMode({
        TEXTVERIFIED_MOCK_MODE: "false",
        TEXTVERIFIED_API_KEY: "k",
        TEXTVERIFIED_API_USERNAME: "u",
      }),
      false
    );
  });

  it("runs create -> poll OTP -> settle lifecycle in mock mode", async () => {
    const services = await listServices({}, { env: mockEnv });
    assert.ok(services.length >= 10);
    assert.ok(services.some((s) => s.refundability === "neverRefundable"));

    let fakeNow = 1_700_000_000_000;
    const opts = { env: mockEnv, now: () => fakeNow, mockOtpDelayMs: 5_000 };

    const created = await createVerification(
      {
        serviceName: "instagram",
        capability: "sms",
        maxPrice: 0.5,
        idempotencyKey: "11111111-1111-4111-8111-111111111111",
      },
      opts
    );
    assert.equal(created.state, "verificationPending");
    assert.ok(created.number.startsWith("+1"));

    // Idempotent retry returns the same reservation
    const retry = await createVerification(
      {
        serviceName: "instagram",
        capability: "sms",
        maxPrice: 0.5,
        idempotencyKey: "11111111-1111-4111-8111-111111111111",
      },
      opts
    );
    assert.equal(retry.id, created.id);

    // Before OTP arrives
    const smsBefore = await listSms({ reservationId: created.id }, opts);
    assert.equal(smsBefore.length, 0);

    // Advance past OTP delay
    fakeNow += 6_000;
    const polled = await getVerification(created.id, opts);
    assert.equal(polled.state, "verificationCompleted");

    const smsAfter = await listSms({ reservationId: created.id }, opts);
    assert.equal(smsAfter.length, 1);
    assert.match(smsAfter[0]!.parsedCode || "", /^\d{6}$/);
  });

  it("enforces maxPrice and supports cancel & report transitions", async () => {
    const fakeNow = 1_700_000_000_000;
    const opts = { env: mockEnv, now: () => fakeNow, mockOtpDelayMs: 30_000 };

    await assert.rejects(
      () =>
        createVerification(
          {
            serviceName: "whatsapp", // $1.50 in mock catalog
            maxPrice: 0.5,
            idempotencyKey: "22222222-2222-4222-8222-222222222222",
          },
          opts
        ),
      (err: unknown) => err instanceof TextVerifiedError && err.status === 409
    );

    const vCancel = await createVerification(
      {
        serviceName: "discord",
        maxPrice: 0.5,
        idempotencyKey: "33333333-3333-4333-8333-333333333333",
      },
      opts
    );
    await cancelVerification(vCancel.id, opts);
    const afterCancel = await getVerification(vCancel.id, opts);
    assert.equal(afterCancel.state, "verificationCanceled");

    const vReport = await createVerification(
      {
        serviceName: "telegram",
        maxPrice: 0.75,
        idempotencyKey: "44444444-4444-4444-8444-444444444444",
      },
      opts
    );
    await reportVerification(vReport.id, opts);
    const afterReport = await getVerification(vReport.id, opts);
    assert.equal(afterReport.state, "verificationReported");
  });

  it("handles neverRefundable refund rules correctly", () => {
    assert.equal(
      shouldRefundVerification({ neverRefundable: false, reason: "cancelled" }),
      true
    );
    assert.equal(
      shouldRefundVerification({ neverRefundable: false, reason: "expired" }),
      true
    );
    assert.equal(
      shouldRefundVerification({ neverRefundable: true, reason: "cancelled" }),
      false
    );
    assert.equal(
      shouldRefundVerification({ neverRefundable: true, reason: "reported" }),
      false
    );
    assert.equal(
      shouldRefundVerification({ neverRefundable: true, reason: "expired" }),
      false
    );
    // Provider failure before number issuance always refunds even for neverRefundable services
    assert.equal(
      shouldRefundVerification({ neverRefundable: true, reason: "failed" }),
      true
    );
  });

  it("gates verifications nav with NEXT_PUBLIC_FEATURE_VERIFICATIONS", () => {
    const prev = process.env.NEXT_PUBLIC_FEATURE_VERIFICATIONS;
    try {
      delete process.env.NEXT_PUBLIC_FEATURE_VERIFICATIONS;
      assert.equal(featureVerificationsEnabled(), false);
      process.env.NEXT_PUBLIC_FEATURE_VERIFICATIONS = "true";
      assert.equal(featureVerificationsEnabled(), true);
    } finally {
      if (prev === undefined) delete process.env.NEXT_PUBLIC_FEATURE_VERIFICATIONS;
      else process.env.NEXT_PUBLIC_FEATURE_VERIFICATIONS = prev;
    }
  });
});
