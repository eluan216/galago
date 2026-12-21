import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { previewBilledQuantity } from "@/lib/marketplace/order-input";
import {
  galagoOrderTotalKobo,
  offerUsdPricing,
  priceUsdOrder,
} from "@/lib/marketplace/pricing";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimit } from "@/lib/security/rate-limit";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return apiError(401, "Unauthorized");

    const rl = rateLimit(`order_quote:${clientKey(req, user.id)}`, 60, 60_000);
    if (!rl.ok) {
      return apiError(429, "Too many requests", {
        retry_after: rl.retryAfterSec,
      });
    }

    const body = (await req.json()) as Record<string, unknown>;
    const offerId = typeof body.offer_id === "string" ? body.offer_id : "";
    if (!UUID.test(offerId)) return apiError(400, "offer_id is required");

    const admin = createAdminClient();
    const { data: offer, error } = await admin
      .from("offers")
      .select(
        "id, min_qty, max_qty, service_type, dripfeed, rate_ngn, rate_usd, metadata, is_active"
      )
      .eq("id", offerId)
      .eq("is_active", true)
      .maybeSingle();
    if (error) throw error;
    if (!offer) return apiError(404, "Offer not found");

    const billed = previewBilledQuantity(
      {
        serviceType: String(offer.service_type || "Default"),
        minQty: Number(offer.min_qty),
        maxQty: Number(offer.max_qty),
        dripfeed: Boolean(offer.dripfeed),
      },
      body
    );
    if (billed == null || billed < 1) {
      return apiError(400, "Enter the order details to see the total");
    }

    const usd = offerUsdPricing(offer);
    if (usd) {
      const price = priceUsdOrder({
        rateUsd: usd.providerRateUsd,
        billedQuantity: billed,
        serviceType: String(offer.service_type || "Default"),
        markupPercent: usd.markupPercent,
        minProfitUsd: usd.minProfitUsd,
        fxRate: usd.fxRate,
      });
      if (!price) return apiError(400, "Could not price this order");
      return NextResponse.json({
        ok: true,
        total_kobo: price.totalKobo,
        total_usd: price.totalUsd,
        fx_rate: price.fxRate,
        currency: "USD",
        quantity: billed,
      });
    }

    const total = galagoOrderTotalKobo({
      rateNgn: offer.rate_ngn || 0,
      quantity: billed,
      serviceType: String(offer.service_type || "Default"),
    });
    if (total <= 0) return apiError(400, "Could not price this order");

    return NextResponse.json({
      ok: true,
      total_kobo: total,
      quantity: billed,
    });
  } catch (err) {
    logServerError("order_quote", err);
    return apiError(500, "Could not price this order");
  }
}
