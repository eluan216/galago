/**
 * POST /api/orders/[id]/refill
 * Request a refill on an eligible completed order.
 * GET  /api/orders/[id]/refill
 * Refresh refill status for the owning user.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  isOwletEnabled,
  owletRefill,
  owletRefillStatus,
} from "@/lib/providers/owlet";
import { SERVICE_UNAVAILABLE } from "@/lib/marketplace/whitelabel";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimit } from "@/lib/security/rate-limit";

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

async function loadOwnedOrder(userId: string, id: string) {
  const admin = createAdminClient();
  const { data: order } = await admin
    .from("orders")
    .select("id, user_id, status, provider_order_id, offer_id, metadata")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  return { admin, order };
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return apiError(401, "Unauthorized");

    const rl = rateLimit(`refill:${clientKey(req, user.id)}`, 10, 60_000);
    if (!rl.ok) {
      return apiError(429, "Too many requests", {
        retry_after: rl.retryAfterSec,
      });
    }

    const { admin, order } = await loadOwnedOrder(user.id, id);
    if (!order) return apiError(404, "Order not found");
    if (order.status !== "completed") {
      return apiError(409, "Refill is available after delivery completes");
    }
    if (!order.provider_order_id) {
      return apiError(409, "Refill is not available for this order");
    }

    const { data: offer } = await admin
      .from("offers")
      .select("refill")
      .eq("id", order.offer_id)
      .maybeSingle();
    if (!offer?.refill) {
      return apiError(409, "Refill is not available for this order");
    }
    if (!isOwletEnabled()) return apiError(503, SERVICE_UNAVAILABLE);

    const metadata = asRecord(order.metadata);
    if (typeof metadata.refill_id === "string" && metadata.refill_id) {
      return NextResponse.json({
        ok: true,
        refill_id: metadata.refill_id,
        status: metadata.refill_status || "Pending",
      });
    }

    try {
      const created = await owletRefill(String(order.provider_order_id));
      await admin
        .from("orders")
        .update({
          metadata: {
            ...metadata,
            refill_id: created.refillId,
            refill_status: "Pending",
            refill_requested_at: new Date().toISOString(),
          },
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);
      await admin.from("order_events").insert({
        order_id: id,
        status: "completed",
        note: "Refill requested",
      });
      return NextResponse.json({
        ok: true,
        refill_id: created.refillId,
        status: "Pending",
      });
    } catch (error) {
      logServerError("provider_refill", error);
      return apiError(502, SERVICE_UNAVAILABLE);
    }
  } catch (err) {
    logServerError("order_refill", err);
    return apiError(500, "Could not request a refill");
  }
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return apiError(401, "Unauthorized");

    const rl = rateLimit(`refill_status:${clientKey(req, user.id)}`, 20, 60_000);
    if (!rl.ok) {
      return apiError(429, "Too many requests", {
        retry_after: rl.retryAfterSec,
      });
    }

    const { admin, order } = await loadOwnedOrder(user.id, id);
    if (!order) return apiError(404, "Order not found");
    const metadata = asRecord(order.metadata);
    const refillId =
      typeof metadata.refill_id === "string" ? metadata.refill_id : "";
    if (!refillId) return apiError(404, "No refill requested");
    if (!isOwletEnabled()) return apiError(503, SERVICE_UNAVAILABLE);

    try {
      const remote = await owletRefillStatus(refillId);
      if (remote.error) {
        logServerError("provider_refill_status", remote.error);
        return apiError(502, SERVICE_UNAVAILABLE);
      }
      const status = remote.status || "Pending";
      await admin
        .from("orders")
        .update({
          metadata: { ...metadata, refill_status: status },
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);
      return NextResponse.json({ ok: true, status });
    } catch (error) {
      logServerError("provider_refill_status", error);
      return apiError(502, SERVICE_UNAVAILABLE);
    }
  } catch (err) {
    logServerError("order_refill_status", err);
    return apiError(500, "Could not load refill status");
  }
}
