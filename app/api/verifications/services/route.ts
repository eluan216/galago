import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  getVerificationPrice,
  isLocalMockFallback,
  isTextVerifiedMockMode,
  listServices,
  type TextVerifiedService,
} from "@/lib/textverified";
import { priceVerificationUsd } from "@/lib/verification-pricing";
import { getUsdNgnRate } from "@/lib/marketplace/fx";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";

const SERVICE_CACHE_TTL_MS = 5 * 60_000;
let servicesCache: {
  key: string;
  at: number;
  services: TextVerifiedService[];
} | null = null;

function formatServiceLabel(service: TextVerifiedService): string {
  if (service.label) return service.label;
  return service.serviceName
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export async function GET(request: NextRequest) {
  try {
    const {
      data: { user },
    } = await (await createClient()).auth.getUser();
    if (!user) {
      return apiError(401, "Unauthorized");
    }

    const rl = rateLimit(
      `verifications_services:${clientKey(request, user.id)}`,
      30,
      60_000
    );
    if (!rl.ok) {
      return apiError(429, "Too many requests");
    }

    const mockMode = isTextVerifiedMockMode();
    const localMock = isLocalMockFallback();
    const quoteService = request.nextUrl.searchParams.get("quote")?.trim();

    const fxQuote = await getUsdNgnRate();

    // Optional single-service live price quote lookup
    if (quoteService) {
      const snap = await getVerificationPrice({
        serviceName: quoteService,
        capability: "sms",
      });
      const priced = priceVerificationUsd(snap.price, fxQuote);
      if (!priced) {
        return apiError(502, "Could not price this service right now.");
      }
      return NextResponse.json({
        serviceName: snap.serviceName,
        priceUsd: priced.customerUsd,
        chargeKobo: priced.chargeKobo,
        chargeNgn: priced.chargeNgn,
        fxRate: fxQuote.rate,
        mockMode,
        localMock,
      });
    }

    const cacheKey = `${mockMode ? "mock" : "live"}:${localMock ? "local" : "remote"}`;
    let rawServices: TextVerifiedService[];
    if (
      servicesCache &&
      servicesCache.key === cacheKey &&
      Date.now() - servicesCache.at < SERVICE_CACHE_TTL_MS
    ) {
      rawServices = servicesCache.services;
    } else {
      rawServices = await listServices({
        numberType: "mobile",
        reservationType: "verification",
      });
      servicesCache = { key: cacheKey, at: Date.now(), services: rawServices };
    }

    const services = rawServices
      .filter((s) => s.capability === "sms" || s.capability === "smsAndVoiceCombo")
      .map((s) => {
        const priced =
          typeof s.priceUsd === "number"
            ? priceVerificationUsd(s.priceUsd, fxQuote)
            : null;
        return {
          serviceName: s.serviceName,
          label: formatServiceLabel(s),
          description: s.description ?? null,
          capability: s.capability,
          neverRefundable: s.refundability === "neverRefundable",
          priceUsd: priced?.customerUsd ?? null,
          chargeKobo: priced?.chargeKobo ?? null,
          chargeNgn: priced?.chargeNgn ?? null,
        };
      });

    return NextResponse.json({
      services,
      fxRate: fxQuote.rate,
      fxSource: fxQuote.source,
      mockMode,
      localMock,
    });
  } catch (err) {
    logServerError("verifications/services", err);
    return apiError(502, "Could not load US verification services.");
  }
}
