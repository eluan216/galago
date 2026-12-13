"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GalagoMark } from "@/components/logo";
import { formatNairaKobo, formatStamp, orderHoldKobo } from "@/lib/telegram/money";

type Tab = "home" | "order" | "orders";
type Phase = "boot" | "outside" | "loading" | "unlinked" | "ready" | "error";

type OrderRow = {
  id: string;
  status: string;
  quantity: number;
  amount_kobo: number;
  created_at: string;
  offer_name: string | null;
};

type Session =
  | { linked: false; dashboard_url: string | null; bot_username: string | null }
  | {
      linked: true;
      username: string | null;
      balance_kobo: number;
      orders: OrderRow[];
      dashboard_url: string | null;
      bot_username: string | null;
    };

type Offer = {
  id: string;
  name: string;
  rate_kobo: string;
  per_1k_kobo: number;
  min_qty: number;
  max_qty: number;
};

type ServiceCard = {
  id: string;
  name: string;
  platform_id: string;
  platform_name: string;
  offers: Offer[];
};

type PlatformChip = { id: string; name: string; emoji: string };

type Catalog = { platforms: PlatformChip[]; services: ServiceCard[] };

type ApiFailure = Error & {
  status?: number;
  code?: string;
  payload?: Record<string, unknown>;
};

const BOT_USERNAME = /^[A-Za-z0-9_]{5,32}$/;

function publicBotLink(): string | null {
  const username = (process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || "")
    .trim()
    .replace(/^@/, "");
  return BOT_USERNAME.test(username) ? `https://t.me/${username}` : null;
}

function fallbackDashboard(): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");
  return base ? `${base}/dashboard/telegram` : "/dashboard/telegram";
}

async function postJson<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const payload = (await response.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
  } & Record<string, unknown>;
  if (!response.ok) {
    const error = new Error(
      typeof payload.error === "string" ? payload.error : "Something went wrong"
    ) as ApiFailure;
    error.status = response.status;
    error.code = typeof payload.code === "string" ? payload.code : undefined;
    error.payload = payload;
    throw error;
  }
  return payload;
}

function pillKind(status: string): string {
  const value = status.toLowerCase();
  if (value === "completed" || value === "delivered" || value === "partial") return "ok";
  if (value === "failed" || value === "cancelled" || value === "canceled") return "bad";
  if (value === "held") return "held";
  return "wait";
}

function openExternal(url: string) {
  const webApp = window.Telegram?.WebApp;
  if (webApp?.openLink) webApp.openLink(url);
  else window.open(url, "_blank", "noopener,noreferrer");
}

export function TelegramMiniApp() {
  const [phase, setPhase] = useState<Phase>("boot");
  const [initData, setInitData] = useState("");
  const [tab, setTab] = useState<Tab>("home");
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [linking, setLinking] = useState(false);
  const [query, setQuery] = useState("");
  const [platformId, setPlatformId] = useState("");
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [activeService, setActiveService] = useState<ServiceCard | null>(null);
  const [activeOffer, setActiveOffer] = useState<Offer | null>(null);
  const [quantityText, setQuantityText] = useState("1000");
  const [targetLink, setTargetLink] = useState("");
  const [placing, setPlacing] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const idempotency = useRef<{ stamp: string; key: string } | null>(null);

  const loadSession = useCallback(async (data: string) => {
    const next = await postJson<Session & { ok: boolean }>("/api/telegram/webapp/session", {
      initData: data,
    });
    setSession(next);
    setPhase(next.linked ? "ready" : "unlinked");
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timeout = window.setTimeout(() => {
      if (!cancelled) setPhase((current) => (current === "boot" ? "outside" : current));
    }, 2500);

    function paintTheme() {
      const webApp = window.Telegram?.WebApp;
      if (!webApp) return;
      const scheme = webApp.colorScheme === "light" ? "light" : "dark";
      document.documentElement.dataset.tgScheme = scheme;
      const bg = webApp.themeParams?.bg_color;
      if (bg) {
        webApp.setHeaderColor?.(bg);
        webApp.setBackgroundColor?.(bg);
      }
    }

    function boot() {
      const webApp = window.Telegram?.WebApp;
      if (!webApp?.initData) {
        if (!cancelled) setPhase("outside");
        return;
      }
      window.clearTimeout(timeout);
      try {
        webApp.ready();
        webApp.expand();
        paintTheme();
        webApp.onEvent?.("themeChanged", paintTheme);
      } catch {
        /* Older Telegram clients omit some WebApp methods. */
      }
      if (!cancelled) {
        setInitData(webApp.initData);
        setPhase("loading");
      }
    }

    if (window.Telegram?.WebApp) boot();
    else {
      const script = document.createElement("script");
      script.src = "https://telegram.org/js/telegram-web-app.js";
      script.async = true;
      script.dataset.telegramWebapp = "true";
      script.onload = () => boot();
      script.onerror = () => {
        if (!cancelled) setPhase("outside");
      };
      document.head.appendChild(script);
    }

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      window.Telegram?.WebApp?.offEvent?.("themeChanged", paintTheme);
    };
  }, []);

  useEffect(() => {
    if (phase !== "loading" || !initData) return;
    let cancelled = false;
    loadSession(initData).catch((issue: unknown) => {
      if (cancelled) return;
      setError(issue instanceof Error ? issue.message : "Could not open Galago");
      setPhase("error");
    });
    return () => {
      cancelled = true;
    };
  }, [phase, initData, loadSession]);

  const loadCatalog = useCallback(
    async (nextQuery: string, nextPlatform: string, serviceId?: string) => {
      if (!initData) return;
      setCatalogLoading(true);
      setCatalogError(null);
      try {
        const data = await postJson<Catalog & { ok: boolean }>("/api/telegram/webapp/catalog", {
          initData,
          query: nextQuery,
          platformId: nextPlatform,
          ...(serviceId ? { serviceId } : {}),
        });
        if (serviceId && data.services[0]) {
          setActiveService(data.services[0]);
          setActiveOffer(data.services[0].offers.length === 1 ? data.services[0].offers[0] : null);
          return;
        }
        setCatalog(data);
      } catch (issue) {
        setCatalogError(issue instanceof Error ? issue.message : "Could not load services");
      } finally {
        setCatalogLoading(false);
      }
    },
    [initData]
  );

  useEffect(() => {
    if (phase !== "ready" || tab !== "order") return;
    const timeout = window.setTimeout(() => {
      void loadCatalog(query, platformId);
    }, 220);
    return () => window.clearTimeout(timeout);
  }, [phase, tab, query, platformId, loadCatalog]);

  const quantity = useMemo(() => {
    if (!/^[1-9]\d{0,8}$/.test(quantityText)) return null;
    const value = Number(quantityText);
    return Number.isSafeInteger(value) ? value : null;
  }, [quantityText]);

  const totalKobo = activeOffer && quantity ? orderHoldKobo(activeOffer.rate_kobo, quantity) : null;
  const quantityInRange =
    activeOffer != null &&
    quantity != null &&
    quantity >= activeOffer.min_qty &&
    quantity <= activeOffer.max_qty;

  function selectTab(next: Tab) {
    window.Telegram?.WebApp?.HapticFeedback?.selectionChanged?.();
    setTab(next);
    if ((next === "home" || next === "orders") && initData) {
      void loadSession(initData).catch(() => undefined);
    }
  }

  function openService(service: ServiceCard) {
    setOrderError(null);
    setActiveService(service);
    setActiveOffer(service.offers.length === 1 ? service.offers[0] : null);
    const offer = service.offers[0];
    if (offer) {
      const start = Math.min(Math.max(1000, offer.min_qty), offer.max_qty);
      setQuantityText(String(start));
    }
  }

  async function submitLink() {
    setLinking(true);
    setError(null);
    try {
      await postJson("/api/telegram/webapp/link", { initData, code });
      await loadSession(initData);
      setCode("");
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "Could not link this account");
    } finally {
      setLinking(false);
    }
  }

  async function submitOrder() {
    if (!activeOffer || !quantity || !quantityInRange || !targetLink.trim() || !totalKobo) {
      setOrderError("Enter a quantity in range and a public http(s) link.");
      return;
    }
    const stamp = `${activeOffer.id}:${quantity}:${targetLink.trim()}`;
    if (idempotency.current?.stamp !== stamp) {
      idempotency.current = { stamp, key: crypto.randomUUID() };
    }
    setPlacing(true);
    setOrderError(null);
    try {
      await postJson("/api/telegram/webapp/order", {
        initData,
        offerId: activeOffer.id,
        quantity,
        targetLink: targetLink.trim(),
        idempotencyKey: idempotency.current.key,
      });
      idempotency.current = null;
      setActiveOffer(null);
      setActiveService(null);
      setTargetLink("");
      await loadSession(initData);
      setTab("orders");
    } catch (issue) {
      const failure = issue as ApiFailure;
      if (failure.code === "insufficient_balance" && failure.payload) {
        const need = Number(failure.payload.need_kobo) || 0;
        const have = Number(failure.payload.balance_kobo) || 0;
        setOrderError(
          `You need ${formatNairaKobo(need)} and have ${formatNairaKobo(have)}. Fund the wallet, then try again.`
        );
      } else if (failure.code === "invalid_quantity" && failure.payload) {
        setOrderError(
          `Quantity must be between ${failure.payload.min_qty ?? "the minimum"} and ${failure.payload.max_qty ?? "the maximum"}.`
        );
      } else {
        setOrderError(failure.message);
      }
    } finally {
      setPlacing(false);
    }
  }

  const dashboardUrl = session?.dashboard_url || fallbackDashboard();
  const botLink = session?.bot_username
    ? `https://t.me/${session.bot_username}`
    : publicBotLink();

  if (phase === "boot" || phase === "loading") {
    return (
      <main className="tg-app">
        <header className="tg-top">
          <Brand />
        </header>
        <section className="tg-wallet" aria-hidden>
          <p className="tg-kicker">Wallet</p>
          <p className="tg-amount">₦ —</p>
        </section>
      </main>
    );
  }

  if (phase === "outside") {
    return (
      <main className="tg-app">
        <section className="tg-panel">
          <Brand />
          <h1>Open Galago in Telegram</h1>
          <p className="tg-muted">
            This app runs inside Telegram. Open the Galago bot, then tap the menu button or Open Galago App.
            The website dashboard is still there for airtime, bills, and funding.
          </p>
          <div className="tg-actions">
            {botLink && (
              <a className="tg-primary" href={botLink} style={{ display: "block", textAlign: "center", textDecoration: "none" }}>
                Open in Telegram
              </a>
            )}
            <a className="tg-ghost" href="/dashboard" style={{ display: "block", textAlign: "center", textDecoration: "none" }}>
              Go to dashboard
            </a>
          </div>
        </section>
      </main>
    );
  }

  if (phase === "error") {
    return (
      <main className="tg-app">
        <section className="tg-panel">
          <Brand />
          <h1>Could not open Galago</h1>
          <p className="tg-alert">{error}</p>
          <button type="button" className="tg-primary" onClick={() => setPhase("loading")}>
            Try again
          </button>
        </section>
      </main>
    );
  }

  if (phase === "unlinked" || !session?.linked) {
    return (
      <main className="tg-app">
        <section className="tg-panel">
          <Brand />
          <h1>Link your Galago account</h1>
          <p className="tg-muted">
            Generate a one-time code from Dashboard → Telegram, then paste it here. The code expires in 10 minutes.
          </p>
          {error && <p className="tg-alert">{error}</p>}
          <label className="tg-field">
            Link code
            <input
              value={code}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder="Paste /start code"
              onChange={(event) => setCode(event.target.value)}
            />
          </label>
          <button type="button" className="tg-primary" disabled={linking || !code.trim()} onClick={() => void submitLink()}>
            {linking ? "Linking…" : "Link account"}
          </button>
          <button type="button" className="tg-ghost" onClick={() => openExternal(dashboardUrl)}>
            Open dashboard to get a code
          </button>
        </section>
      </main>
    );
  }

  const linked = session;

  return (
    <main className="tg-app">
      <header className="tg-top">
        <Brand subtitle={linked.username ? `@${linked.username}` : "Hold until delivered"} />
        <div className="tg-balance-chip">{formatNairaKobo(linked.balance_kobo)}</div>
      </header>

      {tab === "home" && (
        <>
          <section className="tg-wallet">
            <p className="tg-kicker">Available balance</p>
            <p className="tg-amount">{formatNairaKobo(linked.balance_kobo)}</p>
            <p className="tg-hold">Naira wallet. Holds stay until delivery.</p>
          </section>
          <div className="tg-actions">
            <button type="button" className="tg-action" onClick={() => selectTab("order")}>
              <b>New order</b>
              <span className="tg-muted">Marketplace</span>
            </button>
            <button type="button" className="tg-action" onClick={() => selectTab("orders")}>
              <b>My orders</b>
              <span className="tg-muted">{linked.orders.length ? `${linked.orders.length} recent` : "None yet"}</span>
            </button>
          </div>
          <h2 className="tg-section-title">Recent activity</h2>
          <OrderList orders={linked.orders.slice(0, 4)} empty="No marketplace orders yet." />
        </>
      )}

      {tab === "order" && (
        <>
          <input
            className="tg-search"
            value={query}
            placeholder="Search services"
            enterKeyHint="search"
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className="tg-chips">
            <button
              type="button"
              className={platformId ? "tg-chip" : "tg-chip active"}
              onClick={() => setPlatformId("")}
            >
              All
            </button>
            {(catalog?.platforms || []).map((platform) => (
              <button
                key={platform.id}
                type="button"
                className={platformId === platform.id ? "tg-chip active" : "tg-chip"}
                onClick={() => setPlatformId(platform.id)}
              >
                {platform.emoji} {platform.name}
              </button>
            ))}
          </div>
          {catalogError && <p className="tg-alert">{catalogError}</p>}
          {catalogLoading && !catalog && <p className="tg-muted">Loading services…</p>}
          {(catalog?.services || []).map((service) => {
            const lead = service.offers[0];
            if (!lead) return null;
            return (
              <button key={service.id} type="button" className="tg-service" onClick={() => openService(service)}>
                <span className="tg-service-top">
                  <b>{service.name}</b>
                  <span className="tg-money">{formatNairaKobo(lead.per_1k_kobo)}</span>
                </span>
                <span className="tg-service-meta">
                  <span>{service.platform_name || "Marketplace"} · per 1k</span>
                  <span>
                    {lead.min_qty.toLocaleString("en-NG")}–{lead.max_qty.toLocaleString("en-NG")}
                  </span>
                </span>
              </button>
            );
          })}
          {!catalogLoading && catalog && catalog.services.length === 0 && (
            <p className="tg-empty tg-muted">No services match that search.</p>
          )}
        </>
      )}

      {tab === "orders" && (
        <>
          <h2 className="tg-section-title">Orders</h2>
          <OrderList orders={linked.orders} empty="No marketplace orders yet. Place one from the Order tab." />
        </>
      )}

      <nav className="tg-tabs" aria-label="Galago">
        {(
          [
            ["home", "Home"],
            ["order", "Order"],
            ["orders", "Orders"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={tab === id ? "tg-tab active" : "tg-tab"}
            onClick={() => selectTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      {activeService && (
        <div className="tg-sheet" role="presentation" onClick={() => { setActiveService(null); setActiveOffer(null); }}>
          <div
            className="tg-sheet-card"
            role="dialog"
            aria-modal="true"
            aria-label={activeService.name}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="tg-grab" />
            <p className="tg-kicker">{activeService.platform_name || "Marketplace"}</p>
            <h2 style={{ margin: "4px 0 12px", letterSpacing: "-0.03em" }}>{activeService.name}</h2>
            {!activeOffer && (
              <>
                {activeService.offers.map((offer) => (
                  <button key={offer.id} type="button" className="tg-offer" onClick={() => setActiveOffer(offer)}>
                    <b>{offer.name}</b>
                    <span className="tg-service-meta">
                      <span>{formatNairaKobo(offer.per_1k_kobo)} / 1k</span>
                      <span>
                        {offer.min_qty.toLocaleString("en-NG")}–{offer.max_qty.toLocaleString("en-NG")}
                      </span>
                    </span>
                  </button>
                ))}
                {activeService.offers.length >= 6 && (
                  <button
                    type="button"
                    className="tg-ghost"
                    onClick={() => void loadCatalog(query, platformId, activeService.id)}
                  >
                    Load more options
                  </button>
                )}
              </>
            )}
            {activeOffer && (
              <>
                <p className="tg-muted">
                  {activeOffer.name} · {formatNairaKobo(activeOffer.per_1k_kobo)} per 1,000. Min{" "}
                  {activeOffer.min_qty.toLocaleString("en-NG")}, max {activeOffer.max_qty.toLocaleString("en-NG")}.
                </p>
                <label className="tg-field">
                  Quantity
                  <input
                    inputMode="numeric"
                    value={quantityText}
                    onChange={(event) => setQuantityText(event.target.value.replace(/[^\d]/g, ""))}
                  />
                </label>
                <label className="tg-field">
                  Target link
                  <input
                    inputMode="url"
                    autoCapitalize="off"
                    autoCorrect="off"
                    placeholder="https://"
                    value={targetLink}
                    onChange={(event) => setTargetLink(event.target.value)}
                  />
                </label>
                <div className="tg-total">
                  <span>Held until delivered</span>
                  <b>{totalKobo ? formatNairaKobo(totalKobo) : "—"}</b>
                </div>
                {orderError && <p className="tg-alert">{orderError}</p>}
                <button type="button" className="tg-primary" disabled={placing} onClick={() => void submitOrder()}>
                  {placing ? "Placing…" : "Place order"}
                </button>
                {activeService.offers.length > 1 && (
                  <button type="button" className="tg-ghost" onClick={() => setActiveOffer(null)}>
                    Other options
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

function Brand({ subtitle = "Hold until delivered" }: { subtitle?: string }) {
  return (
    <div className="tg-brand">
      <GalagoMark className="h-9 w-9" />
      <div>
        <strong>Galago</strong>
        <span>{subtitle}</span>
      </div>
    </div>
  );
}

function OrderList({ orders, empty }: { orders: OrderRow[]; empty: string }) {
  if (!orders.length) return <p className="tg-empty tg-muted">{empty}</p>;
  return (
    <div className="tg-list">
      {orders.map((order) => (
        <article key={order.id} className="tg-row">
          <div>
            <b>{order.offer_name || "Marketplace order"}</b>
            <span className="tg-muted">
              {formatStamp(order.created_at)} · {order.quantity.toLocaleString("en-NG")}
            </span>
          </div>
          <div style={{ textAlign: "right" }}>
            <div className="tg-money">{formatNairaKobo(order.amount_kobo)}</div>
            <span className={`tg-pill ${pillKind(order.status)}`}>{order.status}</span>
          </div>
        </article>
      ))}
    </div>
  );
}
