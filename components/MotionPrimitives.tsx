"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Eased numeric count-up (requestAnimationFrame, easeOutCubic).
 * Renders the final value on the server and animates from the previous
 * value (0 on first mount) once hydrated, so there is no hydration mismatch.
 */
export function CountUpNumber({
  value,
  format,
  duration = 850,
  className,
  ...rest
}: {
  value: number;
  format: (n: number) => string;
  duration?: number;
  className?: string;
} & Omit<React.HTMLAttributes<HTMLSpanElement>, "children">) {
  const [shown, setShown] = useState(0);
  const fromRef = useRef(0);
  const mounted = useRef(false);

  useEffect(() => {
    const from = mounted.current ? fromRef.current : 0;
    mounted.current = true;
    if (prefersReducedMotion() || from === value) {
      fromRef.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min((now - start) / duration, 1);
      const e = 1 - Math.pow(1 - p, 3);
      const current = from + (value - from) * e;
      fromRef.current = current;
      setShown(p < 1 ? current : value);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return (
    <span className={`tabular-nums ${className ?? ""}`} {...rest}>
      {format(shown)}
    </span>
  );
}

/** Fade + rise entrance with an optional stagger index. Works in server components. */
export function StaggerReveal({
  index = 0,
  as: Tag = "div",
  className = "",
  style,
  children,
  ...rest
}: {
  index?: number;
  as?: "div" | "section" | "header";
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
} & Omit<React.HTMLAttributes<HTMLElement>, "children" | "style">) {
  return (
    <Tag
      className={`g-rise ${className}`}
      style={{ ...style, ["--stagger-index" as string]: index }}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/** Shimmer placeholder block. */
export function SkeletonBlock({
  className = "",
  dark = false,
  style,
}: {
  className?: string;
  dark?: boolean;
  style?: CSSProperties;
}) {
  return (
    <span
      aria-hidden
      className={`g-skeleton ${dark ? "g-skeleton--dark" : ""} ${className}`}
      style={style}
    />
  );
}

/** Skeleton that stands in for a loading table/list. */
export function SkeletonRows({ rows = 4, dark = false }: { rows?: number; dark?: boolean }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={`rounded-[18px] p-4 space-y-3 ${
        dark ? "" : "bg-white shadow-[0_8px_20px_rgba(10,5,90,0.12)]"
      }`}
    >
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3">
          <SkeletonBlock dark={dark} className="h-3.5 w-[22%]" />
          <SkeletonBlock dark={dark} className="h-3.5 w-[18%]" />
          <SkeletonBlock dark={dark} className="h-3.5 flex-1" />
          <SkeletonBlock dark={dark} className="h-3.5 w-[14%]" />
        </div>
      ))}
      <span className="sr-only">Loading…</span>
    </div>
  );
}

const HIDDEN_KEY = "galago_balance_hidden";

/** Hide/show balance preference, shared across dashboard pages and persisted. */
export function useBalanceHidden(): [boolean, () => void] {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    try {
      setHidden(window.localStorage.getItem(HIDDEN_KEY) === "1");
    } catch {
      /* ignore */
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === HIDDEN_KEY) setHidden(e.newValue === "1");
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const toggle = () =>
    setHidden((h) => {
      const next = !h;
      try {
        window.localStorage.setItem(HIDDEN_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  return [hidden, toggle];
}

export function EyeToggle({
  hidden,
  onToggle,
  className = "",
}: {
  hidden: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={hidden}
      aria-label={hidden ? "Show balance" : "Hide balance"}
      className={`g-press grid place-items-center shrink-0 ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        className="w-5 h-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        {hidden ? (
          <>
            <path d="M17.94 17.94A10.07 10.07 0 0112 20c-6 0-10-8-10-8a18.45 18.45 0 015.06-5.94" />
            <path d="M9.9 4.24A9.12 9.12 0 0112 4c6 0 10 8 10 8a18.5 18.5 0 01-2.16 3.19" />
            <path d="M14.12 14.12a3 3 0 01-4.24-4.24" />
            <line x1="1" y1="1" x2="23" y2="23" />
          </>
        ) : (
          <>
            <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
          </>
        )}
      </svg>
    </button>
  );
}

const LIVE_STATUSES = new Set([
  "pending",
  "processing",
  "in_progress",
  "in progress",
  "held",
  "partial",
  "confirming",
]);

export function isLiveStatus(status: string) {
  return LIVE_STATUSES.has(status.toLowerCase());
}

/** Status dot: pulses while an order is still moving. */
export function StatusDot({ status, className = "" }: { status: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={`${isLiveStatus(status) ? "g-live-dot" : "inline-block w-[7px] h-[7px] rounded-full bg-current"} ${className}`}
    />
  );
}

/** Copy-to-clipboard button with a short check-mark confirmation. */
export function CopyButton({
  value,
  label,
  className = "",
  children,
}: {
  value: string;
  label?: string;
  className?: string;
  children?: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  async function copy(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      /* clipboard blocked */
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      title={copied ? "Copied" : label ?? "Copy"}
      aria-label={copied ? "Copied" : label ?? `Copy ${value}`}
      className={`g-press inline-flex items-center gap-1.5 rounded-md ${className}`}
    >
      {children}
      {copied ? (
        <svg key="ok" viewBox="0 0 24 24" className="g-pop w-3.5 h-3.5 text-emerald-600" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M20 6 9 17l-5-5" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 opacity-45" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="9" y="9" width="12" height="12" rx="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      )}
    </button>
  );
}

/** Wraps a price string and briefly highlights it whenever `value` changes. */
export function PricePulse({
  value,
  className = "",
  children,
}: {
  value: string | number;
  className?: string;
  children: ReactNode;
}) {
  const [tick, setTick] = useState(0);
  const prev = useRef(value);
  useEffect(() => {
    if (prev.current !== value) {
      prev.current = value;
      setTick((n) => n + 1);
    }
  }, [value]);
  return (
    <span
      key={tick}
      className={`inline-block px-1.5 -mx-1.5 tabular-nums ${tick > 0 ? "g-price-flash" : ""} ${className}`}
    >
      {children}
    </span>
  );
}
