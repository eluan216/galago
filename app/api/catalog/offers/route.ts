import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  offerUsdPricing,
  startingTotalKobo,
  startingUsdOrderPrice,
} from "@/lib/marketplace/pricing";
import { sanitizeCatalogText } from "@/lib/marketplace/whitelabel";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimit } from "@/lib/security/rate-limit";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return apiError(401, "Unauthorized");

    const rl = rateLimit(`catalog_offers:${clientKey(req, user.id)}`, 60, 60_000);
    if (!rl.ok) {
      return apiError(429, "Too many requests", {
        retry_after: rl.retryAfterSec,
      });
    }

    const serviceId = req.nextUrl.searchParams.get("service_id") || "";
    if (!UUID.test(serviceId)) return apiError(400, "service_id is required");

    const admin = createAdminClient();
    const { data, error } = await admin
      .from("offers")
      .select(
        "id, name, min_qty, max_qty, quality_tier, service_id, service_type, refill, cancel, dripfeed, rate_ngn, rate_usd, metadata"
      )
      .eq("service_id", serviceId)
      .eq("is_active", true)
      .order("rate_ngn")
      .limit(500);
    if (error) throw error;

    const offers = (data || []).map((row) => {
      const usd = offerUsdPricing(row);
      const usdStart = usd
        ? startingUsdOrderPrice({
            rateUsd: usd.providerRateUsd,
            minQty: Number(row.min_qty) || 1,
            serviceType: row.service_type || "Default",
            markupPercent: usd.markupPercent,
            minProfitUsd: usd.minProfitUsd,
            fxRate: usd.fxRate,
          })
        : null;
      return {
        id: row.id,
        name: sanitizeCatalogText(String(row.name || "Option")),
        min_qty: Number(row.min_qty),
        max_qty: Number(row.max_qty),
        quality_tier: row.quality_tier,
        service_id: row.service_id,
        service_type: row.service_type || "Default",
        refill: Boolean(row.refill),
        cancel: Boolean(row.cancel),
        dripfeed: Boolean(row.dripfeed),
        starting_total_kobo: usdStart
          ? usdStart.totalKobo
          : startingTotalKobo({
              rateNgn: row.rate_ngn || 0,
              minQty: Number(row.min_qty) || 1,
              serviceType: row.service_type || "Default",
            }),
        starting_total_usd: usdStart ? usdStart.totalUsd : null,
        fx_rate: usdStart ? usdStart.fxRate : null,
      };
    });

    return NextResponse.json({ offers });
  } catch (err) {
    logServerError("catalog_offers", err);
    return apiError(500, "Could not load options");
  }
}
