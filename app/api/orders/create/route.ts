/**
 * POST /api/orders/create
 * Holds wallet funds, then dispatches fulfilment when enabled.
 * Prices are always calculated on the server.
 */

import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { placeMarketplaceOrder } from "@/lib/marketplace/place-order";
import { userFacingErrorMessage } from "@/lib/marketplace/whitelabel";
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

    const body = (await req.json()) as Record<string, unknown>;
    const key =
      typeof body.idempotency_key === "string" && body.idempotency_key.trim()
        ? body.idempotency_key.trim()
        : randomUUID();

    const placed = await placeMarketplaceOrder({
      userId: user.id,
      offerId: typeof body.offer_id === "string" ? body.offer_id : "",
      quantity: body.quantity == null ? undefined : Number(body.quantity),
      targetLink: body.target_link,
      extras: body,
      idempotencyKey: key,
    });

    if (!placed.ok) {
      switch (placed.code) {
        case "invalid_target":
          return apiError(400, placed.error);
        case "invalid_request":
          return apiError(
            400,
            userFacingErrorMessage(
              placed.error || "Please check the order details and try again."
            )
          );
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
      delivery: {
        started: placed.dispatch === "sent",
      },
    });
  } catch (err) {
    logServerError("orders_create", err);
    return apiError(500, "Internal server error");
  }
}
