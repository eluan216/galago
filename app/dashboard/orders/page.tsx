"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useDashboardLanguage } from "@/components/DashboardLanguageProvider";
import { translate } from "@/lib/dashboard-language";
import {
  CopyButton,
  SkeletonRows,
  StatusDot,
  isLiveStatus,
} from "@/components/MotionPrimitives";

function offerFlags(order: Order) {
  const offers = order.offers;
  if (Array.isArray(offers)) return offers[0] || {};
  return offers || {};
}

function formatNaira(kobo: number) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
  }).format(kobo / 100);
}

type Order = {
  id: string;
  status: string;
  amount_kobo: number;
  quantity: number;
  target_link: string | null;
  provider_order_id?: string | null;
  created_at: string;
  offer_id?: string | null;
  offers?:
    | { refill?: boolean | null; cancel?: boolean | null }
    | Array<{ refill?: boolean | null; cancel?: boolean | null }>
    | null;
};

function OrdersPageContent() {
  const locale = useDashboardLanguage();
  const t = (source: string) => translate(locale, source);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const searchParams = useSearchParams();
  const placedId = searchParams.get("placed");

  const load = useCallback(async () => {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    const { data } = await supabase
      .from("orders")
      .select(
        "id, status, amount_kobo, quantity, target_link, provider_order_id, created_at, offer_id, offers(refill, cancel)"
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50);

    setOrders(data || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      await load();
      if (cancelled) return;
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user || cancelled) return;
        const { data: open } = await supabase
          .from("orders")
          .select("id, status, provider_order_id")
          .eq("user_id", user.id)
          .in("status", ["held", "processing", "partial"])
          .not("provider_order_id", "is", null)
          .limit(8);
        for (const o of open || []) {
          if (cancelled) break;
          try {
            await fetch(`/api/orders/${o.id}/sync`, { method: "POST" });
          } catch {
            /* ignore */
          }
        }
        if (!cancelled && (open?.length || 0) > 0) await load();
      } catch {
        /* ignore */
      }
    }
    boot();
    return () => {
      cancelled = true;
    };
  }, [load]);

  async function cancelOrder(id: string) {
    if (!confirm(t("Cancel this order and return held funds?"))) return;
    setBusyId(id);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/orders/${id}/cancel`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Cancel failed");
      } else {
        setMessage(
          `Cancelled — ${formatNaira(data.released_kobo || 0)} returned`
        );
        await load();
      }
    } catch {
      setError("Network error");
    } finally {
      setBusyId(null);
    }
  }

  async function refillOrder(id: string) {
    setBusyId(id);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/orders/${id}/refill`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Refill failed");
      } else {
        setMessage(`Refill requested · ${data.status || "Pending"}`);
        await load();
      }
    } catch {
      setError("Network error");
    } finally {
      setBusyId(null);
    }
  }

  async function syncProvider(id: string) {
    setBusyId(id);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/orders/${id}/sync`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sync failed");
      } else {
        const action = data.action || "ok";
        setMessage(`Updated · ${action}`);
        await load();
      }
    } catch {
      setError("Network error");
    } finally {
      setBusyId(null);
    }
  }

  const openStatuses = ["held", "processing", "partial"];

  return (
    <div className="space-y-6">
      <div className="g-rise flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black uppercase tracking-tight text-white">
            {t("Orders")}
          </h1>
          <p className="text-white/65 text-[13px] mt-1">
            {t("Funds held until delivery is confirmed")}
          </p>
        </div>
        <Link
          href="/dashboard/orders/new"
          className="btn-galago btn-galago-sm shrink-0"
        >
          {t("New order")}
        </Link>
      </div>

      {error && (
        <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[13px]">
          {error}
        </div>
      )}
      {placedId && (
        <div
          role="status"
          className="g-rise flex flex-wrap items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--li)]/30 border border-[var(--li)] text-[var(--ink)] text-[13px] font-medium"
        >
          <svg viewBox="0 0 24 24" className="g-pop w-4 h-4 text-[#1f6b00]" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M20 6 9 17l-5-5" />
          </svg>
          <span>{t("Order placed. Funds are held until delivery.")}</span>
          <CopyButton value={placedId} label={t("Copy order ID")} className="font-mono text-[12px] underline-offset-2 hover:underline">
            {placedId.slice(0, 8)}…
          </CopyButton>
        </div>
      )}

      {message && (
        <div className="px-3.5 py-2.5 rounded-xl bg-[var(--li)]/30 border border-[var(--li)] text-[var(--ink)] text-[13px] font-medium">
          {message}
        </div>
      )}

      {loading ? (
        <SkeletonRows rows={5} />
      ) : orders.length === 0 ? (
        <div className="g-rise bg-white text-[var(--ink)] rounded-[22px] px-6 py-14 text-center shadow-[0_10px_30px_rgba(10,5,90,0.15)]">
          <p className="text-[var(--mu)] text-[13px]">{t("No orders yet.")}</p>
          <Link
            href="/dashboard/orders/new"
            className="inline-block mt-3 text-[var(--bl)] text-[13px] font-bold hover:underline"
          >
            {t("Place your first order")}
          </Link>
        </div>
      ) : (
        <div className="g-rise bg-white text-[var(--ink)] rounded-[18px] overflow-hidden shadow-[0_8px_20px_rgba(10,5,90,0.12)]" style={{ ["--stagger-index" as string]: 1 }}>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-[var(--ink)]/10 text-[var(--mu)] text-left">
                  <th className="px-4 py-2.5 font-semibold">ID</th>
                  <th className="px-4 py-2.5 font-semibold">{t("Status")}</th>
                  <th className="px-4 py-2.5 font-semibold">{t("Qty")}</th>
                  <th className="px-4 py-2.5 font-semibold">{t("Amount")}</th>
                  <th className="px-4 py-2.5 font-semibold">{t("Date")}</th>
                  <th className="px-4 py-2.5 font-semibold">{t("Actions")}</th>
                </tr>
              </thead>
              <tbody className="g-stagger">
                {orders.map((o) => (
                  <tr
                    key={o.id}
                    className="border-b border-[var(--ink)]/6 last:border-0"
                  >
                    <td className="px-4 py-2.5 font-mono text-[12px]">
                      <CopyButton
                        value={o.id}
                        label={t("Copy order ID")}
                        className="hover:text-[var(--bl)]"
                      >
                        {o.id.slice(0, 8)}…
                      </CopyButton>
                    </td>
                    <td className="px-4 py-2.5 capitalize">
                      <span className="inline-flex items-center gap-1.5">
                      {isLiveStatus(o.status) && <StatusDot status={o.status} />}
                      <span
                        className={
                          o.status === "held"
                            ? "text-amber-600 font-semibold"
                            : o.status === "processing"
                              ? "text-sky-600 font-semibold"
                              : o.status === "completed"
                                ? "text-emerald-600 font-semibold"
                                : o.status === "failed"
                                  ? "text-rose-600 font-semibold"
                                  : ""
                        }
                      >
                        {t(o.status)}
                      </span>
                      </span>
                      {o.status === "failed" && (
                        <span className="block text-[10px] font-medium text-rose-500/80 normal-case mt-0.5">
                          {t("Funds returned")}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">{o.quantity}</td>
                    <td className="px-4 py-2.5 tabular-nums font-medium">
                      {formatNaira(o.amount_kobo)}
                    </td>
                    <td className="px-4 py-2.5 text-[var(--mu)]">
                      {new Date(o.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-2.5">
                      {openStatuses.includes(o.status) ? (
                        <div className="flex flex-wrap gap-1.5">
                          {o.provider_order_id && (
                            <button
                              type="button"
                              disabled={busyId === o.id}
                              onClick={() => syncProvider(o.id)}
                              className="g-press text-[11px] font-bold uppercase tracking-wide px-2.5 py-1 rounded-full bg-[var(--bl)] text-white disabled:opacity-50"
                            >
                              {busyId === o.id ? "…" : t("Sync")}
                            </button>
                          )}
                          {(o.status === "held" && !o.provider_order_id) ||
                          (o.provider_order_id && offerFlags(o).cancel) ? (
                            <button
                              type="button"
                              disabled={busyId === o.id}
                              onClick={() => cancelOrder(o.id)}
                              className="g-press text-[11px] font-bold uppercase tracking-wide px-2.5 py-1 rounded-full border border-[var(--ink)]/30 text-[var(--ink)] disabled:opacity-50"
                            >
                              {t("Cancel")}
                            </button>
                          ) : null}
                        </div>
                      ) : o.status === "completed" && offerFlags(o).refill ? (
                        <button
                          type="button"
                          disabled={busyId === o.id}
                          onClick={() => refillOrder(o.id)}
                          className="g-press text-[11px] font-bold uppercase tracking-wide px-2.5 py-1 rounded-full bg-[var(--bl)] text-white disabled:opacity-50"
                        >
                          {t("Refill")}
                        </button>
                      ) : o.status === "failed" ? (
                        <span className="text-rose-600/70 text-[11px] font-medium">
                          {t("Returned")}
                        </span>
                      ) : (
                        <span className="text-[var(--mu)] text-[11px]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="text-white/50 text-[11px] leading-relaxed">
        <strong className="text-white/70">{t("Sync")}</strong>{" "}
        {t(
          "checks delivery and settles or releases automatically when delivery is confirmed."
        )}{" "}
        <strong className="text-white/70">{t("Cancel")}</strong>{" "}
        {t("is available before delivery starts, and later when the option supports it.")}{" "}
        <strong className="text-white/70">{t("Refill")}</strong>{" "}
        {t("can be requested on eligible completed orders.")}
      </p>
    </div>
  );
}

export default function OrdersPage() {
  return (
    <Suspense fallback={<SkeletonRows rows={5} />}>
      <OrdersPageContent />
    </Suspense>
  );
}
