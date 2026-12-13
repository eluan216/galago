import { NextRequest } from "next/server";
import { placeMarketplaceOrder } from "@/lib/marketplace/place-order";
import { logServerError } from "@/lib/security/http";
import { parseMiniAppOrder } from "@/lib/telegram/webapp";
import {
  authorizeWebApp,
  readJsonBody,
  webAppJson,
} from "@/lib/telegram/webapp-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const body = await readJsonBody(request);
  const parsed = parseMiniAppOrder(body);
  if (!parsed.ok) return webAppJson({ error: parsed.error }, 400);

  const auth = await authorizeWebApp(request, parsed.initData);
  if (!auth.ok) return auth.response;
  if (!auth.account) {
    return webAppJson({ error: "Link your Galago account first.", code: "not_linked" }, 403);
  }

  try {
    const placed = await placeMarketplaceOrder({
      userId: auth.account.user_id,
      offerId: parsed.order.offerId,
      quantity: parsed.order.quantity,
      targetLink: parsed.order.targetLink,
      idempotencyKey: parsed.order.idempotencyKey,
    });
    if (!placed.ok) {
      switch (placed.code) {
        case "invalid_target":
          return webAppJson({ error: placed.error, code: placed.code }, 400);
        case "invalid_request":
          return webAppJson({ error: "Could not place this order", code: placed.code }, 400);
        case "offer_not_found":
          return webAppJson({ error: "That option is no longer available", code: placed.code }, 404);
        case "invalid_quantity":
          return webAppJson(
            {
              error: "That quantity is outside the range for this option",
              code: placed.code,
              min_qty: placed.minQty,
              max_qty: placed.maxQty,
            },
            400
          );
        case "insufficient_balance":
          return webAppJson(
            {
              error: "Insufficient wallet balance",
              code: placed.code,
              need_kobo: placed.needKobo,
              balance_kobo: placed.balanceKobo,
            },
            402
          );
        case "rejected":
          return webAppJson({ error: "Could not place this order", code: placed.code }, 400);
        default: {
          const _exhaustive: never = placed;
          return _exhaustive;
        }
      }
    }

    return webAppJson({
      ok: true,
      order_id: placed.orderId,
      status: placed.status,
      amount_kobo: placed.amountKobo,
      balance_after_kobo: placed.balanceAfterKobo,
      dispatch: placed.dispatch,
    });
  } catch (error) {
    logServerError("telegram_webapp_order", error);
    return webAppJson({ error: "Could not place this order" }, 500);
  }
}
