"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CopyButton,
  PricePulse,
  SkeletonRows,
  StaggerReveal,
  StatusDot,
} from "@/components/MotionPrimitives";

type VerificationService = {
  serviceName: string;
  label: string;
  description: string | null;
  capability: "sms" | "voice" | "smsAndVoiceCombo";
  neverRefundable: boolean;
  priceUsd: number | null;
  chargeKobo: number | null;
  chargeNgn: number | null;
};

type NumberVerification = {
  id: string;
  provider_verification_id: string | null;
  is_mock: boolean;
  service_name: string;
  service_label: string;
  capability: string;
  phone_number: string | null;
  never_refundable: boolean;
  customer_usd: number;
  charge_kobo: number;
  held_kobo: number;
  status:
    | "pending"
    | "active"
    | "completed"
    | "cancelled"
    | "reported"
    | "expired"
    | "failed";
  provider_state: string | null;
  sms_code: string | null;
  sms_content: string | null;
  sms_from: string | null;
  sms_received_at: string | null;
  provider_error: string | null;
  expires_at: string | null;
  created_at: string;
};

const POPULAR_SERVICES = [
  "instagram",
  "whatsapp",
  "telegram",
  "google",
  "discord",
  "twitter",
  "tiktok",
  "openai",
];

const cardClass =
  "bg-white text-[var(--ink)] rounded-[22px] p-5 sm:p-6 shadow-[0_10px_30px_rgba(10,5,90,0.18)]";
const inputClass =
  "w-full bg-[var(--of)] border-2 border-[var(--ink)]/15 rounded-xl px-3.5 py-2.5 text-[14px] text-[var(--ink)] focus:outline-none focus:border-[var(--bl)] transition";

function formatNaira(kobo: number) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 2,
  }).format(kobo / 100);
}

function formatUsd(usd: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(usd);
}

function formatUsPhone(raw: string | null): string {
  if (!raw) return "Assigning…";
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) {
    return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `+1 (${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return raw;
}

function formatCountdown(msLeft: number): string {
  if (msLeft <= 0) return "00:00";
  const totalSec = Math.ceil(msLeft / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function statusPillClasses(status: NumberVerification["status"]): string {
  switch (status) {
    case "completed":
      return "bg-emerald-500/15 text-emerald-700 border border-emerald-500/25";
    case "active":
    case "pending":
      return "bg-[var(--bl)]/10 text-[var(--bl)] border border-[var(--bl)]/25";
    case "cancelled":
    case "expired":
      return "bg-slate-200 text-slate-700 border border-slate-300";
    case "reported":
    case "failed":
      return "bg-rose-500/15 text-rose-700 border border-rose-500/25";
  }
}

function statusLabel(status: NumberVerification["status"]): string {
  switch (status) {
    case "pending":
      return "Starting";
    case "active":
      return "Waiting for SMS";
    case "completed":
      return "Code received";
    case "cancelled":
      return "Cancelled";
    case "reported":
      return "Reported";
    case "expired":
      return "Timed out";
    case "failed":
      return "Failed";
  }
}

export default function VerificationsPage() {
  const [services, setServices] = useState<VerificationService[]>([]);
  const [verifications, setVerifications] = useState<NumberVerification[]>([]);
  const [mockMode, setMockMode] = useState(true);
  const [fxRate, setFxRate] = useState<number | null>(null);
  const [loadingServices, setLoadingServices] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedServiceName, setSelectedServiceName] = useState("");
  const [liveQuote, setLiveQuote] = useState<{
    serviceName: string;
    priceUsd: number;
    chargeKobo: number;
  } | null>(null);
  const [quoting, setQuoting] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadServices = useCallback(async () => {
    setLoadingServices(true);
    try {
      const res = await fetch("/api/verifications/services", {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not load US verification services.");
        return;
      }
      const list = (data.services || []) as VerificationService[];
      setServices(list);
      setMockMode(Boolean(data.mockMode));
      setFxRate(typeof data.fxRate === "number" ? data.fxRate : null);
      if (list.length > 0) {
        setSelectedServiceName((prev) => prev || list[0]!.serviceName);
      }
    } catch {
      setError("Network error while loading verification services.");
    } finally {
      setLoadingServices(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await fetch("/api/verifications", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) {
        setVerifications((data.verifications || []) as NumberVerification[]);
        if (typeof data.mockMode === "boolean") setMockMode(data.mockMode);
      }
    } catch {
      /* ignore transient error */
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    void loadServices();
    void loadHistory();
  }, [loadServices, loadHistory]);

  const selectedService = useMemo(
    () =>
      services.find((s) => s.serviceName === selectedServiceName) ?? null,
    [services, selectedServiceName]
  );

  // Fetch on-demand price quote when a live service doesn't include a cached price
  useEffect(() => {
    if (!selectedService || selectedService.chargeKobo != null) {
      setLiveQuote(null);
      return;
    }
    let cancelled = false;
    setQuoting(true);
    fetch(
      `/api/verifications/services?quote=${encodeURIComponent(selectedService.serviceName)}`,
      { cache: "no-store" }
    )
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (cancelled) return;
        if (ok && typeof d.chargeKobo === "number") {
          setLiveQuote({
            serviceName: d.serviceName,
            priceUsd: d.priceUsd,
            chargeKobo: d.chargeKobo,
          });
        }
      })
      .catch(() => {
        /* ignore */
      })
      .finally(() => {
        if (!cancelled) setQuoting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedService]);

  const activeVerification = useMemo(
    () =>
      verifications.find(
        (v) => v.status === "active" || v.status === "pending"
      ) ?? null,
    [verifications]
  );

  // Live 1s countdown tick while an active verification exists
  useEffect(() => {
    if (!activeVerification) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activeVerification]);

  // Auto-poll active verification every 4 seconds until OTP arrives or expires
  useEffect(() => {
    if (!activeVerification || activeVerification.status !== "active") return;
    const activeId = activeVerification.id;
    let stopped = false;

    async function poll() {
      try {
        const res = await fetch(`/api/verifications/${activeId}`, {
          cache: "no-store",
        });
        if (!res.ok || stopped) return;
        const data = await res.json();
        const updated = data.verification as NumberVerification | undefined;
        if (!updated) return;
        setVerifications((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
        if (updated.status === "completed") {
          setNotice(
            updated.sms_code
              ? `Verification code received: ${updated.sms_code}`
              : "SMS received and verification settled."
          );
        } else if (updated.status === "expired") {
          setNotice(
            data.refunded
              ? "Verification timed out. Your wallet hold was refunded."
              : "Verification timed out."
          );
        }
      } catch {
        /* keep polling */
      }
    }

    const interval = window.setInterval(() => void poll(), 4000);
    return () => {
      stopped = true;
      window.clearInterval(interval);
    };
  }, [activeVerification]);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return services.slice(0, 40);
    return services
      .filter(
        (s) =>
          s.label.toLowerCase().includes(q) ||
          s.serviceName.toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [services, search]);

  const effectiveChargeKobo =
    selectedService?.chargeKobo ??
    (liveQuote && liveQuote.serviceName === selectedService?.serviceName
      ? liveQuote.chargeKobo
      : null);
  const effectivePriceUsd =
    selectedService?.priceUsd ??
    (liveQuote && liveQuote.serviceName === selectedService?.serviceName
      ? liveQuote.priceUsd
      : null);

  async function handleGetNumber() {
    if (!selectedService || submitting) return;
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      const idempotencyKey = crypto.randomUUID();
      const res = await fetch("/api/verifications", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          serviceName: selectedService.serviceName,
          capability: "sms",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not assign a US number.");
        return;
      }

      const created = data.verification as NumberVerification;
      setVerifications((prev) => [
        created,
        ...prev.filter((item) => item.id !== created.id),
      ]);
      setNotice(
        `US number assigned for ${created.service_label}. Waiting for SMS code…`
      );
    } catch {
      setError("Network error while requesting a US number.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAction(
    id: string,
    action: "cancel" | "report"
  ) {
    if (actingId) return;
    setError(null);
    setNotice(null);
    setActingId(id);

    try {
      const res = await fetch(`/api/verifications/${id}/${action}`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || `Could not ${action} verification.`);
        return;
      }
      if (data.verification) {
        const updated = data.verification as NumberVerification;
        setVerifications((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
      }
      setNotice(
        data.refunded
          ? `Verification ${action === "cancel" ? "cancelled" : "reported"}. Your wallet hold has been refunded.`
          : `Verification ${action === "cancel" ? "cancelled" : "reported"}. (This service is non-refundable.)`
      );
    } catch {
      setError(`Network error while trying to ${action} verification.`);
    } finally {
      setActingId(null);
    }
  }

  const timeLeftMs = activeVerification?.expires_at
    ? Math.max(0, Date.parse(activeVerification.expires_at) - nowMs)
    : 0;

  return (
    <div className="space-y-5 sm:space-y-6 py-2">
      {/* Header */}
      <StaggerReveal index={0} className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--li)] text-[var(--ink)] px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider">
              US Non-VoIP SIMs
            </span>
            {mockMode && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--hold)]/20 text-[var(--hold)] border border-[var(--hold)]/40 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider">
                Mock Mode
              </span>
            )}
          </div>
          <h1 className="mt-2 font-display text-[clamp(26px,4.5vw,38px)] font-bold leading-tight text-white">
            US Number Verifications
          </h1>
          <p className="mt-1 text-sm text-white/75 max-w-xl">
            Receive one-time SMS verification codes on real US carrier numbers.
            Funds are held from your Naira wallet and automatically refunded if
            no code arrives.
          </p>
        </div>

        {fxRate && (
          <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 px-3.5 py-2 text-xs text-white/80">
            <div className="uppercase tracking-wider text-[10px] text-white/60 font-bold">
              USD → NGN Rate
            </div>
            <div className="font-bold text-white tabular-nums mt-0.5">
              $1 = ₦{fxRate.toLocaleString("en-NG", { maximumFractionDigits: 2 })}
            </div>
          </div>
        )}
      </StaggerReveal>

      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-rose-500/20 border border-rose-400/40 text-white px-4 py-3 text-sm font-medium"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-2xl bg-[var(--li)]/15 border border-[var(--li)]/40 text-[var(--li)] px-4 py-3 text-sm font-semibold"
        >
          {notice}
        </div>
      )}

      {/* Active Verification Live Card */}
      {activeVerification && (
        <StaggerReveal index={1}>
          <div className="rounded-[24px] p-5 sm:p-6 bg-gradient-to-br from-[var(--bl)] via-[var(--bl2)] to-[var(--night-mid)] border border-white/20 shadow-[0_14px_38px_rgba(10,5,90,0.45)] text-white">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <StatusDot status="processing" className="text-[var(--li)]" />
                <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--li)]">
                  Active US Number • {activeVerification.service_label}
                </span>
              </div>
              <div className="inline-flex items-center gap-2 rounded-full bg-black/25 px-3 py-1 text-xs font-bold tabular-nums">
                <span className="text-white/65">Expires in</span>
                <span className="text-[var(--li)]">
                  {formatCountdown(timeLeftMs)}
                </span>
              </div>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl bg-black/25 border border-white/15 p-4">
                <div className="text-[11px] uppercase tracking-wider text-white/60 font-bold">
                  US Phone Number
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span className="font-mono text-xl sm:text-2xl font-extrabold tracking-tight text-white tabular-nums">
                    {formatUsPhone(activeVerification.phone_number)}
                  </span>
                  {activeVerification.phone_number && (
                    <CopyButton
                      value={activeVerification.phone_number}
                      label="Copy US phone number"
                      className="bg-white/15 hover:bg-white/25 text-white px-2.5 py-1.5 text-xs font-bold"
                    >
                      Copy
                    </CopyButton>
                  )}
                </div>
                <p className="mt-2 text-xs text-white/65">
                  Paste this number into {activeVerification.service_label}. We
                  poll automatically every 4 seconds.
                </p>
              </div>

              <div className="rounded-2xl bg-black/25 border border-white/15 p-4 flex flex-col justify-between">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-white/60 font-bold">
                    SMS Verification Code
                  </div>
                  {activeVerification.sms_code ? (
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="font-mono text-2xl sm:text-3xl font-black tracking-widest text-[var(--li)]">
                        {activeVerification.sms_code}
                      </span>
                      <CopyButton
                        value={activeVerification.sms_code}
                        label="Copy OTP code"
                        className="bg-[var(--li)] text-[var(--ink)] px-3 py-1.5 text-xs font-extrabold"
                      >
                        Copy Code
                      </CopyButton>
                    </div>
                  ) : (
                    <div className="mt-2.5 flex items-center gap-2 text-sm text-white/80">
                      <span className="inline-block w-2 h-2 rounded-full bg-[var(--li)] animate-ping" />
                      Listening for incoming SMS…
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={actingId === activeVerification.id}
                    onClick={() =>
                      void handleAction(activeVerification.id, "cancel")
                    }
                    className="g-press rounded-xl bg-white/15 hover:bg-white/25 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    {actingId === activeVerification.id
                      ? "Working…"
                      : "Cancel & Refund"}
                  </button>
                  <button
                    type="button"
                    disabled={actingId === activeVerification.id}
                    onClick={() =>
                      void handleAction(activeVerification.id, "report")
                    }
                    className="g-press rounded-xl bg-rose-500/25 hover:bg-rose-500/35 border border-rose-300/30 px-3.5 py-2 text-xs font-bold text-rose-100 disabled:opacity-50"
                  >
                    Report Bad Number
                  </button>
                </div>
              </div>
            </div>
          </div>
        </StaggerReveal>
      )}

      {/* Main Picker & Order Card */}
      <StaggerReveal index={2} className="grid gap-5 lg:grid-cols-12">
        <div className={`${cardClass} lg:col-span-7 space-y-4`}>
          <div>
            <h2 className="text-lg font-extrabold text-[var(--ink)]">
              Choose a Service
            </h2>
            <p className="text-xs text-[var(--mu)] mt-0.5">
              Search US SMS-capable apps and platforms.
            </p>
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Instagram, WhatsApp, Telegram, Google, OpenAI…"
            className={inputClass}
          />

          {/* Quick popular chips */}
          <div className="flex flex-wrap gap-1.5">
            {POPULAR_SERVICES.map((name) => {
              const svc = services.find(
                (s) => s.serviceName.toLowerCase() === name
              );
              if (!svc) return null;
              const isSelected = selectedServiceName === svc.serviceName;
              return (
                <button
                  key={svc.serviceName}
                  type="button"
                  onClick={() => setSelectedServiceName(svc.serviceName)}
                  className={`g-press rounded-full px-3 py-1 text-xs font-bold transition ${
                    isSelected
                      ? "bg-[var(--bl)] text-white"
                      : "bg-[var(--of)] text-[var(--ink)] hover:bg-[var(--bl)]/10"
                  }`}
                >
                  {svc.label}
                </button>
              );
            })}
          </div>

          {loadingServices ? (
            <SkeletonRows rows={5} />
          ) : filteredServices.length === 0 ? (
            <p className="text-sm text-[var(--mu)] py-6 text-center">
              No matching US services found.
            </p>
          ) : (
            <div className="max-h-[300px] overflow-y-auto divide-y divide-[var(--ink)]/10 rounded-2xl border border-[var(--ink)]/10">
              {filteredServices.map((svc) => {
                const isSelected = selectedServiceName === svc.serviceName;
                return (
                  <button
                    key={svc.serviceName}
                    type="button"
                    onClick={() => setSelectedServiceName(svc.serviceName)}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition ${
                      isSelected
                        ? "bg-[var(--bl)]/10"
                        : "hover:bg-[var(--of)]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-[var(--ink)] truncate">
                          {svc.label}
                        </span>
                        {svc.neverRefundable && (
                          <span className="rounded-md bg-amber-100 text-amber-800 px-1.5 py-0.5 text-[10px] font-extrabold uppercase">
                            Non-refundable
                          </span>
                        )}
                      </div>
                      {svc.description && (
                        <p className="text-xs text-[var(--mu)] truncate mt-0.5">
                          {svc.description}
                        </p>
                      )}
                    </div>

                    <div className="text-right shrink-0">
                      {svc.chargeKobo != null ? (
                        <>
                          <div className="text-sm font-extrabold text-[var(--ink)] tabular-nums">
                            {formatNaira(svc.chargeKobo)}
                          </div>
                          {svc.priceUsd != null && (
                            <div className="text-[11px] text-[var(--mu)] tabular-nums">
                              {formatUsd(svc.priceUsd)}
                            </div>
                          )}
                        </>
                      ) : (
                        <span className="text-xs font-semibold text-[var(--bl)]">
                          Select for price
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Summary & CTA Card */}
        <div className={`${cardClass} lg:col-span-5 flex flex-col justify-between gap-5`}>
          <div className="space-y-4">
            <div>
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--bl)]">
                Verification Summary
              </span>
              <h2 className="text-xl font-extrabold text-[var(--ink)] mt-1">
                {selectedService ? selectedService.label : "Select a service"}
              </h2>
            </div>

            <div className="rounded-2xl bg-[var(--of)] p-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-[var(--mu)]">Country / Line</span>
                <span className="font-bold text-[var(--ink)]">
                  United States (+1 Mobile)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--mu)]">Capability</span>
                <span className="font-bold text-[var(--ink)]">SMS OTP</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--mu)]">Refund Policy</span>
                <span className="font-bold text-[var(--ink)]">
                  {selectedService?.neverRefundable
                    ? "Non-refundable"
                    : "Auto-refund if no SMS"}
                </span>
              </div>
              <div className="border-t border-[var(--ink)]/10 pt-2.5 flex items-baseline justify-between">
                <span className="font-bold text-[var(--ink)]">Wallet Hold</span>
                <div className="text-right">
                  {quoting ? (
                    <span className="text-xs text-[var(--mu)]">Quoting…</span>
                  ) : effectiveChargeKobo != null ? (
                    <>
                      <PricePulse
                        value={effectiveChargeKobo}
                        className="text-xl font-black text-[var(--bl)]"
                      >
                        {formatNaira(effectiveChargeKobo)}
                      </PricePulse>
                      {effectivePriceUsd != null && (
                        <div className="text-xs text-[var(--mu)] tabular-nums">
                          {formatUsd(effectivePriceUsd)}
                        </div>
                      )}
                    </>
                  ) : (
                    <span className="text-sm font-bold text-[var(--mu)]">—</span>
                  )}
                </div>
              </div>
            </div>

            {selectedService?.neverRefundable && (
              <p className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
                <strong>Heads up:</strong> TextVerified marks this service as{" "}
                <code>neverRefundable</code>. Cancelling or timing out will not
                refund the wallet hold.
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={!selectedService || submitting || quoting}
            onClick={() => void handleGetNumber()}
            className="btn-galago w-full py-3.5 text-sm disabled:opacity-50"
          >
            {submitting ? "Assigning US Number…" : "Get US Number"}
          </button>
        </div>
      </StaggerReveal>

      {/* Recent Verifications */}
      <StaggerReveal index={3} className={cardClass}>
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-extrabold text-[var(--ink)]">
              Recent Verifications
            </h2>
            <p className="text-xs text-[var(--mu)]">
              Your latest US SMS numbers and received OTP codes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadHistory()}
            className="g-press rounded-xl bg-[var(--of)] hover:bg-[var(--bl)]/10 px-3 py-1.5 text-xs font-bold text-[var(--ink)]"
          >
            Refresh
          </button>
        </div>

        {loadingHistory ? (
          <SkeletonRows rows={4} />
        ) : verifications.length === 0 ? (
          <p className="text-sm text-[var(--mu)] py-8 text-center">
            No US verifications yet. Pick a service above to get your first
            number.
          </p>
        ) : (
          <div className="divide-y divide-[var(--ink)]/10">
            {verifications.map((v) => (
              <div
                key={v.id}
                className="py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-sm text-[var(--ink)]">
                      {v.service_label}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusPillClasses(v.status)}`}
                    >
                      <StatusDot
                        status={v.status === "active" ? "processing" : v.status}
                      />
                      {statusLabel(v.status)}
                    </span>
                    {v.is_mock && (
                      <span className="rounded bg-slate-100 text-slate-600 px-1.5 py-0.5 text-[10px] font-bold uppercase">
                        Mock
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--mu)]">
                    {v.phone_number && (
                      <CopyButton
                        value={v.phone_number}
                        label="Copy phone number"
                        className="font-mono font-semibold text-[var(--ink)]"
                      >
                        {formatUsPhone(v.phone_number)}
                      </CopyButton>
                    )}
                    <span>
                      {new Date(v.created_at).toLocaleString("en-NG", {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>

                  {v.sms_content && (
                    <p className="text-xs text-[var(--ink)]/80 bg-[var(--of)] rounded-lg px-2.5 py-1.5 mt-1 max-w-xl">
                      {v.sms_content}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {v.sms_code && (
                    <CopyButton
                      value={v.sms_code}
                      label="Copy OTP code"
                      className="rounded-xl bg-[var(--li)]/40 border border-[var(--li2)]/50 px-3 py-1.5 font-mono text-sm font-black text-[var(--ink)]"
                    >
                      {v.sms_code}
                    </CopyButton>
                  )}

                  <div className="text-right">
                    <div className="text-sm font-extrabold text-[var(--ink)] tabular-nums">
                      {formatNaira(v.charge_kobo)}
                    </div>
                    <div className="text-[11px] text-[var(--mu)] tabular-nums">
                      {formatUsd(Number(v.customer_usd))}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </StaggerReveal>
    </div>
  );
}
