"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { useDashboardLanguage } from "@/components/DashboardLanguageProvider";
import { translate } from "@/lib/dashboard-language";
import {
  fieldsForServiceType,
  normalizeServiceType,
  SUBSCRIPTION_DELAYS,
  type OrderField,
} from "@/lib/marketplace/service-types";
import { PricePulse, SkeletonBlock } from "@/components/MotionPrimitives";
import {
  resolveSelectedPlatform,
  type MenuPlatform,
  type MenuService,
} from "@/lib/catalog/menu";

type Platform = { id: string; name: string };
type Service = {
  id: string;
  name: string;
  platform_id: string | null;
  category: string | null;
  action: string | null;
  offerCount: number;
};
type Offer = {
  id: string;
  name: string;
  min_qty: number;
  max_qty: number;
  quality_tier: string | null;
  service_id: string;
  service_type: string;
  refill: boolean;
  cancel: boolean;
  dripfeed: boolean;
  starting_total_kobo: number;
  starting_total_usd?: number | null;
  fx_rate?: number | null;
};

const ACTION_LABELS: Record<string, string> = {
  followers: "Followers",
  likes: "Likes",
  views: "Views",
  members: "Members",
  subscribers: "Subscribers",
  engagement: "Engagement",
  plays: "Plays",
  streams: "Streams",
  comments: "Comments",
  comment_likes: "Comment likes",
  shares: "Shares",
  reposts: "Reposts",
  saves: "Saves",
  votes: "Votes",
  traffic: "Traffic",
  reactions: "Reactions",
  impressions: "Impressions",
  downloads: "Downloads",
  watch_hours: "Watch hours",
  listeners: "Listeners",
  clicks: "Clicks",
};

function formatUsd(value: number) {
  const digits = value !== 0 && Math.abs(value) < 0.01 ? 4 : 2;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

/** Dual display: "$1.23 (≈ ₦1,968)" in USD mode, "₦1,968 (≈ $1.23)" in NGN mode. */
function formatDual(
  kobo: number,
  usd: number | null | undefined,
  mode: "USD" | "NGN"
) {
  const naira = formatNaira(kobo);
  if (usd == null || !Number.isFinite(usd)) return naira;
  return mode === "USD"
    ? formatUsd(usd) + " (≈ " + naira + ")"
    : naira + " (≈ " + formatUsd(usd) + ")";
}

function formatNaira(kobo: number) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
  }).format(kobo / 100);
}

const inputClass =
  "w-full bg-[var(--of)] border-2 border-[var(--ink)]/15 rounded-xl px-3.5 py-2.5 text-[14px] text-[var(--ink)] focus:outline-none focus:border-[var(--bl)] transition";

const FORCE_SYNC_KEY = "galago_catalog_force_v3";

export default function NewOrderPage() {
  const locale = useDashboardLanguage();
  const t = useCallback((source: string) => translate(locale, source), [locale]);
  const router = useRouter();
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [platform, setPlatform] = useState("");
  const [action, setAction] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [offerId, setOfferId] = useState("");
  const [offerQuery, setOfferQuery] = useState("");
  const [quantity, setQuantity] = useState(100);
  const [targetLink, setTargetLink] = useState("");
  const [comments, setComments] = useState("");
  const [username, setUsername] = useState("");
  const [usernames, setUsernames] = useState("");
  const [hashtag, setHashtag] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [media, setMedia] = useState("");
  const [groups, setGroups] = useState("");
  const [keywords, setKeywords] = useState("");
  const [answerNumber, setAnswerNumber] = useState(1);
  const [minQty, setMinQty] = useState(10);
  const [maxQty, setMaxQty] = useState(20);
  const [posts, setPosts] = useState(1);
  const [oldPosts, setOldPosts] = useState("");
  const [delay, setDelay] = useState(0);
  const [expiry, setExpiry] = useState("");
  const [runs, setRuns] = useState("");
  const [interval, setInterval] = useState("");
  const [country, setCountry] = useState("NG");
  const [device, setDevice] = useState(5);
  const [trafficType, setTrafficType] = useState(3);
  const [googleKeyword, setGoogleKeyword] = useState("");
  const [referringUrl, setReferringUrl] = useState("");
  const [loadingOffers, setLoadingOffers] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [totalKobo, setTotalKobo] = useState(0);
  const [totalUsd, setTotalUsd] = useState<number | null>(null);
  const [priceCurrency, setPriceCurrency] = useState<"USD" | "NGN">("USD");
  const [catalogueError, setCatalogueError] = useState<string | null>(null);

  const loadCatalogue = useCallback(async () => {
    // The menu is built server-side (/api/catalog/menu) with the admin client.
    // Reading services with an an embedded offers count from the browser fails
    // with 403 since offers became column-restricted, which made every
    // platform show "No services for this platform yet".
    try {
      const res = await fetch("/api/catalog/menu", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCatalogueError(
          t("Could not load services right now. Please refresh the page.")
        );
        return;
      }
      const plats = (data.platforms as MenuPlatform[]) || [];
      const svcs = ((data.services as MenuService[]) || []).filter(
        (svc) => svc.offerCount > 0
      );
      const populated = new Set(svcs.map((svc) => svc.platform_id));
      const visible = plats.filter((p) => populated.has(p.id));
      setPlatforms(visible);
      setServices(svcs);
      setPlatform((current) =>
        resolveSelectedPlatform(current, {
          platforms: visible,
          defaultPlatformId:
            typeof data.defaultPlatformId === "string"
              ? data.defaultPlatformId
              : "",
        })
      );
      setCatalogueError(null);
    } catch {
      setCatalogueError(
        t("Could not load services right now. Please refresh the page.")
      );
    }
  }, [t]);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { data: wallet } = await supabase
          .from("wallets")
          .select("balance_kobo")
          .eq("user_id", user.id)
          .single();
        setBalance(wallet?.balance_kobo ?? 0);
      }

      await loadCatalogue();
    }
    load();
  }, [loadCatalogue]);

  useEffect(() => {
    let cancelled = false;
    async function refreshCatalogue() {
      try {
        const alreadyForced =
          typeof window !== "undefined" &&
          window.sessionStorage.getItem(FORCE_SYNC_KEY) === "1";
        const force = !alreadyForced;
        const res = await fetch("/api/catalog/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ force }),
        });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setNotice(
            data.error ||
              t("Live catalogue unavailable — showing saved services.")
          );
          return;
        }
        if (force && typeof window !== "undefined") {
          window.sessionStorage.setItem(FORCE_SYNC_KEY, "1");
        }
        if (!data.skipped && data.offers) {
          await loadCatalogue();
          if (cancelled) return;
          setNotice(
            `${t("Catalogue updated")} · ${Number(data.services || 0).toLocaleString()} groups · ${data.offers.toLocaleString()} ${t(
              "options"
            )}`
          );
        }
      } catch {
        if (!cancelled) {
          setNotice(t("Live catalogue unavailable — showing saved services."));
        }
      }
    }
    refreshCatalogue();
    return () => {
      cancelled = true;
    };
  }, [loadCatalogue, t]);

  const servicesForPlatform = useMemo(() => {
    if (!platform) return [];
    return services.filter((s) => s.platform_id === platform);
  }, [platform, services]);

  const actionsForPlatform = useMemo(() => {
    const set = new Map<string, number>();
    for (const s of servicesForPlatform) {
      const a = (s.action || "engagement").toLowerCase();
      set.set(a, (set.get(a) || 0) + s.offerCount);
    }
    return [...set.entries()]
      .map(([id, count]) => ({
        id,
        label:
          ACTION_LABELS[id] ||
          id.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        count,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [servicesForPlatform]);

  const servicesForStep = useMemo(() => {
    if (!platform || !action) return [];
    return servicesForPlatform.filter(
      (s) => (s.action || "engagement").toLowerCase() === action
    );
  }, [platform, action, servicesForPlatform]);

  useEffect(() => {
    if (servicesForStep.length === 1 && serviceId !== servicesForStep[0]!.id) {
      const only = servicesForStep[0]!;
      setServiceId(only.id);
      void loadOffers(only.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [servicesForStep, serviceId]);

  const filteredOffers = useMemo(() => {
    const q = offerQuery.trim().toLowerCase();
    if (!q) return offers;
    return offers.filter((o) => o.name.toLowerCase().includes(q));
  }, [offers, offerQuery]);

  async function loadOffers(nextServiceId: string) {
    setOffers([]);
    setOfferId("");
    setOfferQuery("");
    if (!nextServiceId) return;
    setLoadingOffers(true);
    try {
      const res = await fetch(
        `/api/catalog/offers?service_id=${encodeURIComponent(nextServiceId)}`
      );
      const data = await res.json();
      setOffers((data.offers as Offer[]) || []);
    } catch {
      setOffers([]);
    }
    setLoadingOffers(false);
  }

  function resetFromPlatform(next: string) {
    setPlatform(next);
    setAction("");
    setServiceId("");
    setOfferId("");
    setOffers([]);
    setOfferQuery("");
  }

  function resetFromAction(next: string) {
    setAction(next);
    setServiceId("");
    setOfferId("");
    setOffers([]);
    setOfferQuery("");
  }

  const selectedOffer = offers.find((o) => o.id === offerId);
  const serviceType = normalizeServiceType(selectedOffer?.service_type) || "Default";
  const fields: OrderField[] = selectedOffer
    ? fieldsForServiceType(serviceType, { dripfeed: selectedOffer.dripfeed })
    : [];

  const orderBody = useMemo(() => {
    if (!selectedOffer) return null;
    return {
      offer_id: selectedOffer.id,
      quantity,
      target_link: targetLink.trim(),
      comments,
      username,
      usernames,
      hashtag,
      hashtags,
      media,
      groups,
      keywords,
      answer_number: answerNumber,
      min: minQty,
      max: maxQty,
      posts,
      old_posts: oldPosts,
      delay,
      expiry,
      runs,
      interval,
      country,
      device,
      type_of_traffic: trafficType,
      google_keyword: googleKeyword,
      referring_url: referringUrl,
    };
  }, [
    selectedOffer,
    quantity,
    targetLink,
    comments,
    username,
    usernames,
    hashtag,
    hashtags,
    media,
    groups,
    keywords,
    answerNumber,
    minQty,
    maxQty,
    posts,
    oldPosts,
    delay,
    expiry,
    runs,
    interval,
    country,
    device,
    trafficType,
    googleKeyword,
    referringUrl,
  ]);

  useEffect(() => {
    if (!orderBody) {
      setTotalKobo(0);
      setTotalUsd(null);
      return;
    }
    let cancelled = false;
    const handle = window.setTimeout(async () => {
      try {
        const res = await fetch("/api/orders/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(orderBody),
        });
        const data = await res.json();
        if (!cancelled) {
          setTotalKobo(res.ok ? Number(data.total_kobo) || 0 : 0);
          setTotalUsd(
            res.ok && data.total_usd != null && Number.isFinite(Number(data.total_usd))
              ? Number(data.total_usd)
              : null
          );
        }
      } catch {
        if (!cancelled) {
          setTotalKobo(0);
          setTotalUsd(null);
        }
      }
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [orderBody]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!offerId || !selectedOffer || !orderBody) return;

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/orders/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(orderBody),
      });

      const data = await res.json();

      if (!res.ok) {
        if (data.code === "insufficient_balance" || res.status === 402) {
          setError(
            data.error ||
              t("Insufficient balance. Fund your wallet first.")
          );
        } else {
          setError(data.error || "Failed to place order");
        }
        setLoading(false);
        return;
      }

      router.push(`/dashboard/orders?placed=${data.order_id}`);
    } catch {
      setError("Network error");
      setLoading(false);
    }
  }

  function show(field: OrderField) {
    return fields.includes(field);
  }

  return (
    <div className="max-w-lg space-y-6">
      <div className="g-rise">
        <Link
          href="/dashboard/orders"
          className="text-white/60 text-[12px] font-semibold hover:text-[var(--li)] transition-colors"
        >
          {t("← Orders")}
        </Link>
        <h1 className="text-2xl font-black uppercase tracking-tight text-white mt-2">
          {t("New order")}
        </h1>
        <p className="text-white/65 text-[13px] mt-1">
          {t("Social engagements")} · {t("Balance")}{" "}
          {balance === null ? "…" : formatNaira(balance)}
          {" · "}
          <Link href="/dashboard/wallet" className="text-[var(--li)] hover:underline">
            {t("Fund wallet")}
          </Link>
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="g-rise bg-white text-[var(--ink)] rounded-[22px] p-5 sm:p-6 space-y-4 shadow-[0_10px_30px_rgba(10,5,90,0.15)]"
        style={{ ["--stagger-index" as string]: 1 }}
      >
        {error && (
          <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[13px] space-y-1">
            <p className="m-0">{error}</p>
            {(error.toLowerCase().includes("balance") ||
              error.toLowerCase().includes("fund")) && (
              <Link
                href="/dashboard/wallet"
                className="inline-block font-bold text-[var(--bl)] hover:underline"
              >
                {t("Open wallet →")}
              </Link>
            )}
          </div>
        )}

        <div>
          <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
            1 · {t("Platform")}
          </label>
          <select
            value={platform}
            onChange={(e) => resetFromPlatform(e.target.value)}
            required
            className={inputClass}
          >
            <option value="">{t("Select a platform")}</option>
            {platforms.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {platform && (
          <div>
            <label className="block text-[12px] font-semibold text-[var(--mu)] mb-2">
              2 · {t("What do you need?")}
            </label>
            {actionsForPlatform.length === 0 ? (
              <p className="text-[13px] text-[var(--mu)]">
                {catalogueError ||
                  t("No services for this platform yet. Wait for catalogue sync or try another platform.")}
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {actionsForPlatform.map((a) => {
                  const active = action === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => resetFromAction(a.id)}
                      className={`g-press px-3.5 py-2 rounded-full text-[13px] font-bold border-2 ${
                        active
                          ? "bg-[var(--bl)] border-[var(--bl)] text-white"
                          : "border-[var(--ink)]/15 text-[var(--ink)] hover:border-[var(--bl)]"
                      }`}
                    >
                      {t(a.label)}
                      <span
                        className={`ml-1.5 text-[11px] font-semibold ${
                          active ? "text-white/70" : "text-[var(--mu)]"
                        }`}
                      >
                        {a.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {platform && action && servicesForStep.length > 1 && (
          <div>
            <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
              3 · {t("Service")}
              <span className="ml-1.5 font-normal text-[var(--mu)]/70">
                ({servicesForStep.length})
              </span>
            </label>
            <select
              value={serviceId}
              onChange={(e) => {
                setServiceId(e.target.value);
                loadOffers(e.target.value);
              }}
              required
              className={inputClass}
            >
              <option value="">{t("Select a service")}</option>
              {servicesForStep.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.offerCount > 1 ? ` · ${s.offerCount}` : ""}
                </option>
              ))}
            </select>
          </div>
        )}

        {serviceId && (
          <div className="space-y-2">
            <label className="block text-[12px] font-semibold text-[var(--mu)]">
              {servicesForStep.length > 1 ? "4" : "3"} · {t("Option")}
              {offers.length > 0 && (
                <span className="ml-1.5 font-normal text-[var(--mu)]/70">
                  ({offers.length}
                  {offers.length >= 500 ? "+" : ""})
                </span>
              )}
            </label>
            {offers.length > 6 && (
              <input
                type="search"
                value={offerQuery}
                onChange={(e) => setOfferQuery(e.target.value)}
                placeholder={t("Search options…")}
                className={inputClass}
              />
            )}
            <select
              value={offerId}
              onChange={(e) => {
                setOfferId(e.target.value);
                const o = offers.find((x) => x.id === e.target.value);
                if (o) {
                  setQuantity(o.min_qty);
                  setMinQty(o.min_qty);
                  setMaxQty(Math.min(o.max_qty, Math.max(o.min_qty, o.min_qty * 2)));
                }
              }}
              required
              className={inputClass}
              disabled={loadingOffers}
            >
              <option value="">
                {loadingOffers ? t("Loading…") : t("Select an option")}
              </option>
              {filteredOffers.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} · {t("from")}{" "}
                  {formatDual(
                    o.starting_total_kobo,
                    o.starting_total_usd,
                    priceCurrency
                  )}
                </option>
              ))}
            </select>
            {!loadingOffers && offers.length === 0 && (
              <p className="text-[11px] text-[var(--mu)]">
                {t("No options for this service yet.")}
              </p>
            )}
            {!loadingOffers && offers.length > 0 && filteredOffers.length === 0 && (
              <p className="text-[11px] text-[var(--mu)]">
                {t("No options match your search.")}
              </p>
            )}
          </div>
        )}

        {selectedOffer && (
          <>
            {show("quantity") && (
              <div>
                <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                  {t("Quantity")} ({selectedOffer.min_qty}–{selectedOffer.max_qty})
                </label>
                <input
                  type="number"
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  min={selectedOffer.min_qty}
                  max={selectedOffer.max_qty}
                  required
                  className={inputClass}
                />
              </div>
            )}

            {show("link") && (
              <div>
                <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                  {t("Target link")}
                </label>
                <input
                  type="url"
                  value={targetLink}
                  onChange={(e) => setTargetLink(e.target.value)}
                  placeholder="https://…"
                  required
                  className={inputClass}
                />
              </div>
            )}

            {show("comments") && (
              <div>
                <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                  {t("Comments")} ({selectedOffer.min_qty}–{selectedOffer.max_qty})
                </label>
                <textarea
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  rows={5}
                  required
                  placeholder={t("One comment per line")}
                  className={inputClass}
                />
              </div>
            )}

            {show("username") && (
              <div>
                <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                  {t("Username")}
                </label>
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  className={inputClass}
                />
              </div>
            )}

            {show("usernames") && (
              <div>
                <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                  {t("Usernames")}
                </label>
                <textarea
                  value={usernames}
                  onChange={(e) => setUsernames(e.target.value)}
                  rows={4}
                  required
                  placeholder={t("One username per line")}
                  className={inputClass}
                />
              </div>
            )}

            {show("hashtag") && (
              <div>
                <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                  {t("Hashtag")}
                </label>
                <input
                  value={hashtag}
                  onChange={(e) => setHashtag(e.target.value)}
                  required
                  className={inputClass}
                />
              </div>
            )}

            {show("hashtags") && (
              <div>
                <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                  {t("Hashtags")}
                </label>
                <textarea
                  value={hashtags}
                  onChange={(e) => setHashtags(e.target.value)}
                  rows={3}
                  required
                  className={inputClass}
                />
              </div>
            )}

            {show("media") && (
              <div>
                <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                  {t("Media link")}
                </label>
                <input
                  type="url"
                  value={media}
                  onChange={(e) => setMedia(e.target.value)}
                  required
                  className={inputClass}
                />
              </div>
            )}

            {show("groups") && (
              <div>
                <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                  {t("Groups")}
                </label>
                <textarea
                  value={groups}
                  onChange={(e) => setGroups(e.target.value)}
                  rows={3}
                  required
                  className={inputClass}
                />
              </div>
            )}

            {show("keywords") && (
              <div>
                <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                  {t("Keywords")}
                </label>
                <textarea
                  value={keywords}
                  onChange={(e) => setKeywords(e.target.value)}
                  rows={3}
                  required
                  className={inputClass}
                />
              </div>
            )}

            {show("answer_number") && (
              <div>
                <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                  {t("Poll answer number")}
                </label>
                <input
                  type="number"
                  min={1}
                  value={answerNumber}
                  onChange={(e) => setAnswerNumber(Number(e.target.value))}
                  required
                  className={inputClass}
                />
              </div>
            )}

            {show("min") && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                    {t("Min")}
                  </label>
                  <input
                    type="number"
                    value={minQty}
                    onChange={(e) => setMinQty(Number(e.target.value))}
                    min={selectedOffer.min_qty}
                    max={selectedOffer.max_qty}
                    required
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                    {t("Max")}
                  </label>
                  <input
                    type="number"
                    value={maxQty}
                    onChange={(e) => setMaxQty(Number(e.target.value))}
                    min={selectedOffer.min_qty}
                    max={selectedOffer.max_qty}
                    required
                    className={inputClass}
                  />
                </div>
              </div>
            )}

            {show("posts") && (
              <div>
                <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                  {t("Future posts")}
                </label>
                <input
                  type="number"
                  min={1}
                  value={posts}
                  onChange={(e) => setPosts(Number(e.target.value))}
                  required
                  className={inputClass}
                />
              </div>
            )}

            {show("delay") && (
              <div>
                <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                  {t("Delay (minutes)")}
                </label>
                <select
                  value={delay}
                  onChange={(e) => setDelay(Number(e.target.value))}
                  className={inputClass}
                >
                  {SUBSCRIPTION_DELAYS.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {show("expiry") && (
              <div>
                <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                  {t("Expiry (optional, d/m/yyyy)")}
                </label>
                <input
                  value={expiry}
                  onChange={(e) => setExpiry(e.target.value)}
                  placeholder="31/12/2026"
                  className={inputClass}
                />
              </div>
            )}

            {show("runs") && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                    {t("Drip-feed runs (optional)")}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={runs}
                    onChange={(e) => setRuns(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                    {t("Interval minutes")}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={interval}
                    onChange={(e) => setInterval(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
            )}

            {show("country") && (
              <div>
                <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                  {t("Country")}
                </label>
                <input
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  required
                  className={inputClass}
                />
              </div>
            )}

            {show("device") && (
              <div>
                <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                  {t("Device")}
                </label>
                <select
                  value={device}
                  onChange={(e) => setDevice(Number(e.target.value))}
                  className={inputClass}
                >
                  <option value={1}>{t("Desktop")}</option>
                  <option value={2}>{t("Mobile (Android)")}</option>
                  <option value={3}>{t("Mobile (iOS)")}</option>
                  <option value={4}>{t("Mixed mobile")}</option>
                  <option value={5}>{t("Mixed mobile and desktop")}</option>
                </select>
              </div>
            )}

            {show("type_of_traffic") && (
              <div>
                <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                  {t("Traffic type")}
                </label>
                <select
                  value={trafficType}
                  onChange={(e) => setTrafficType(Number(e.target.value))}
                  className={inputClass}
                >
                  <option value={1}>{t("Google keyword")}</option>
                  <option value={2}>{t("Custom referrer")}</option>
                  <option value={3}>{t("Blank referrer")}</option>
                </select>
              </div>
            )}

            {trafficType === 1 && show("google_keyword") && (
              <div>
                <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                  {t("Google keyword")}
                </label>
                <input
                  value={googleKeyword}
                  onChange={(e) => setGoogleKeyword(e.target.value)}
                  required
                  className={inputClass}
                />
              </div>
            )}

            {trafficType === 2 && show("referring_url") && (
              <div>
                <label className="block text-[12px] font-semibold text-[var(--mu)] mb-1.5">
                  {t("Referring URL")}
                </label>
                <input
                  type="url"
                  value={referringUrl}
                  onChange={(e) => setReferringUrl(e.target.value)}
                  required
                  className={inputClass}
                />
              </div>
            )}

            {totalUsd != null && (
              <div className="flex justify-end gap-1" role="group" aria-label="Price currency">
                {(["USD", "NGN"] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setPriceCurrency(code)}
                    aria-pressed={priceCurrency === code}
                    className={
                      "g-press rounded-lg border-2 px-2.5 py-1 text-[12px] font-bold transition-colors " +
                      (priceCurrency === code
                        ? "border-[var(--ink)] bg-[var(--ink)] text-white"
                        : "border-[var(--ink)]/10 text-[var(--mu)]")
                    }
                  >
                    {code === "USD" ? "$ USD" : "₦ NGN"}
                  </button>
                ))}
              </div>
            )}

            <div
              className="bg-[var(--of)] border-2 border-[var(--ink)]/10 rounded-xl px-4 py-3 flex justify-between items-center"
              aria-live="polite"
            >
              <span className="text-[var(--mu)] text-[13px] font-semibold">
                {t("Total (held)")}
              </span>
              {offerId && !totalKobo ? (
                <SkeletonBlock className="h-6 w-36" />
              ) : (
                <PricePulse
                  value={`${totalKobo}|${totalUsd}|${priceCurrency}`}
                  className="text-lg font-black"
                >
                  {totalKobo
                    ? formatDual(totalKobo, totalUsd, priceCurrency)
                    : "—"}
                </PricePulse>
              )}
            </div>
          </>
        )}

        <button
          type="submit"
          disabled={loading || !offerId}
          className="btn-galago w-full"
        >
          {loading ? t("Placing order…") : t("Place order · hold funds")}
        </button>

        <p className="text-[var(--mu)] text-[11px] text-center leading-relaxed">
          {t("Funds are held until delivery. You only pay for what lands.")}
        </p>

        {notice && (
          <p className="text-[var(--mu)] text-[11px] text-center">{notice}</p>
        )}
      </form>
    </div>
  );
}
