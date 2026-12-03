/**
 * POST /api/orders/create
 * 1) hold_order RPC (wallet hold + order row)
 * 2) Owlet dispatch when enabled
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { randomUUID } from "crypto";
import {
  isOwletEnabled,
  isOwletServiceCode,
  owletAddOrder,
} from "@/lib/providers/owlet";
import { apiError, logServerError, validateTargetLink } from "@/lib/security/http";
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
    const { offer_id, quantity, target_link, idempotency_key } = body;

    if (!offer_id || !quantity || quantity < 1) {
      return apiError(400, "offer_id and quantity are required");
    }

    const linkCheck = validateTargetLink(target_link);
    if (!linkCheck.ok) return apiError(400, linkCheck.error);

    const admin = createAdminClient();
    const key = idempotency_key || randomUUID();
    const { data: result, error } = await admin.rpc("hold_order", {
      p_user_id: user.id,
      p_offer_id: offer_id,
      p_quantity: quantity,
      p_target_link: linkCheck.url,
      p_idempotency_key: key,
    });
    if (error) {
      logServerError("hold_order", error);
      return apiError(500, "Could not hold funds");
    }
    const value = result as Record<string, unknown>;
    if (!value.ok) {
      const code = value.code;
      if (code === "offer_not_found") return apiError(404, "Offer not found");
      if (code === "invalid_quantity") {
        return apiError(
          400,
          `Quantity must be between ${value.min_qty} and ${value.max_qty}`
        );
      }
      if (code === "insufficient_balance") {
        const need = Number(value.need_kobo) || 0;
        const bal = Number(value.balance_kobo) || 0;
        return NextResponse.json(
          {
            error: `Insufficient balance. Need ₦${(need / 100).toLocaleString()} · you have ₦${(bal / 100).toLocaleString()}. Fund your wallet first.`,
            need_kobo: value.need_kobo,
            balance_kobo: value.balance_kobo,
            code: "insufficient_balance",
          },
          { status: 402 }
        );
      }
      return apiError(400, "Could not hold funds");
    }

    const orderId = String(value.order_id || value.id || "");
    let provider: Record<string, unknown> = { dispatched: false };

    if (orderId && isOwletEnabled()) {
      const { data: offer } = await admin
        .from("offers")
        .select("provider_code, name")
        .eq("id", offer_id)
        .single();

      const code = offer?.provider_code;
      if (isOwletServiceCode(code)) {
        try {
          const { orderId: owletOrderId } = await owletAddOrder({
            service: Number(code),
            link: linkCheck.url,
            quantity: Number(quantity),
          });

          await admin
            .from("orders")
            .update({
              status: "processing",
              provider_order_id: owletOrderId,
              metadata: {
                ...(typeof value.metadata === "object" && value.metadata
                  ? (value.metadata as object)
                  : {}),
                provider: "owlet",
                owlet_service: Number(code),
              },
              updated_at: new Date().toISOString(),
            })
            .eq("id", orderId);

          await admin.from("order_events").insert({
            order_id: orderId,
            status: "processing",
            note: `Dispatched to provider · ref ${owletOrderId}`,
          });

          provider = {
            dispatched: true,
            provider: "owlet",
            provider_order_id: owletOrderId,
          };
        } catch (dispatchErr) {
          logServerError("owlet_dispatch", dispatchErr);
          await admin.from("order_events").insert({
            order_id: orderId,
            status: "held",
            note: "Provider dispatch failed (held for retry)",
          });
          provider = { dispatched: false, error: "provider_dispatch_failed" };
        }
      }
    }

    return NextResponse.json({
      ok: true,
      order_id: value.order_id,
      status: value.status,
      amount_kobo: value.amount_kobo,
      balance_after_kobo: value.balance_after_kobo,
      provider: {
        dispatched: provider.dispatched,
        provider: provider.provider,
        provider_order_id: provider.provider_order_id,
      },
    });
  } catch (err) {
    logServerError("orders_create", err);
    return apiError(500, "Internal server error");
  }
}
