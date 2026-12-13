/**
 * POST /api/orders/create
 * Holds wallet funds, then dispatches to Owlet when that provider is enabled.
 */

import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { placeMarketplaceOrder } from "@/lib/marketplace/place-order";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimit } from "@/lib/security/rate-limit";

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return apiError(401, "Unauthorized");

    const rl = rateLimit(`order_create:${clientKey(req, user.id)}`, 30, 60_000);
    if (!rl.ok) {
      return apiError(429, "Too many requests", {
        retry_after: rl.retryAfterSec,
      });
    }

    const body = await req.json();
    const { offer_id, quantity, target_link, idempotency_key } = body ?? {};
    const key =
      typeof idempotency_key === "string" && idempotency_key.trim()
        ? idempotency_key.trim()
        : randomUUID();

    const placed = await placeMarketplaceOrder({
      userId: user.id,
      offerId: typeof offer_id === "string" ? offer_id : "",
      quantity: Number(quantity),
      targetLink: target_link,
      idempotencyKey: key,
    });

    if (!placed.ok) {
      switch (placed.code) {
        case "invalid_target":
          return apiError(400, placed.error);
        case "invalid_request":
          return apiError(400, "offer_id and quantity are required");
        case "offer_not_found":
          return apiError(404, "Offer not found");
        case "invalid_quantity":
          return apiError(
            400,
            `Quantity must be between ${placed.minQty} and ${placed.maxQty}`
          );
        case "insufficient_balance":
          return NextResponse.json(
            {
              error: `Insufficient balance. Need ₦${(placed.needKobo / 100).toLocaleString()} · you have ₦${(placed.balanceKobo / 100).toLocaleString()}. Fund your wallet first.`,
              need_kobo: placed.needKobo,
              balance_kobo: placed.balanceKobo,
              code: "insufficient_balance",
            },
            { status: 402 }
          );
        case "rejected":
          return apiError(400, "Could not hold funds");
        default: {
          const _exhaustive: never = placed;
          return _exhaustive;
        }
      }
    }

    return NextResponse.json({
      ok: true,
      order_id: placed.orderId,
      status: placed.status,
      amount_kobo: placed.amountKobo,
      balance_after_kobo: placed.balanceAfterKobo,
      provider: {
        dispatched: placed.dispatch === "sent",
        provider: placed.dispatch === "sent" ? "owlet" : undefined,
        provider_order_id: placed.providerOrderId || undefined,
      },
    });
  } catch (err) {
    logServerError("orders_create", err);
    return apiError(500, "Internal server error");
  }
}
