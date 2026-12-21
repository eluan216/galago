"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Soft sign-in launch overlay for the dashboard.
 *
 * Plays once per sign-in:
 *  - password / Google One Tap / signup sets sessionStorage "galago_launch_pending"
 *  - the auth callback (Google OAuth, magic links, email confirmation) lands on
 *    /dashboard?launch=1
 *  - the first authenticated dashboard visit in a fresh browser session
 *    (no "galago_launch_seen") also plays it, as a fallback
 * Never replays on reloads or subpage navigation within the same session.
 * Click or tap anywhere skips it; prefers-reduced-motion skips it.
 */

export const LAUNCH_PENDING_KEY = "galago_launch_pending";
export const LAUNCH_SEEN_KEY = "galago_launch_seen";

const HOLD_MS = 1030;
const EXIT_MS = 320;
const BOOT_ID = "galago-launch-boot";

/** Call right after a successful client-side sign-in, before navigating. */
export function markSignInLaunchPending() {
  try {
    window.sessionStorage.setItem(LAUNCH_PENDING_KEY, "1");
    window.sessionStorage.removeItem(LAUNCH_SEEN_KEY);
  } catch {
    /* storage unavailable (private mode / blocked) */
  }
}

/**
 * Runs synchronously while the dashboard HTML streams in, before first paint,
 * so the launch covers the dashboard from the very first frame (no flash of
 * content before hydration). Mirrors the decision logic in the effect below,
 * but does not consume any flags.
 */
export const LAUNCH_BOOT_SCRIPT =
  '(function(){try{var d=document.documentElement;var ss=sessionStorage;' +
  'var p=ss.getItem("' + LAUNCH_PENDING_KEY + '")==="1";' +
  'var s=ss.getItem("' + LAUNCH_SEEN_KEY + '")==="1";' +
  'var q=new URLSearchParams(location.search).get("launch")==="1";' +
  'var r=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;' +
  'if(!r&&(q||p||!s)){d.setAttribute("data-galago-launch","on");' +
  'd.setAttribute("data-galago-launch-t0",String(performance.now()));}}catch(e){}})();';

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

function LaunchStage({ name }: { name?: string | null }) {
  const first = name?.trim() || null;
  return (
    <>
      <div className="g-launch__field" aria-hidden />
      <div className="g-launch__halo" aria-hidden />
      <div className="g-launch__stage">
        <div className="g-launch__emblem">
          <span className="g-launch__ring" aria-hidden />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" width={84} height={84} />
        </div>
        <p className="g-launch__title">
          {first ? (
            <>
              Welcome back, <span>{first}</span>
            </>
          ) : (
            "Welcome to Galago"
          )}
        </p>
        <p className="g-launch__sub">Your workspace is ready</p>
        <div className="g-launch__track" aria-hidden />
      </div>
    </>
  );
}

/** Server-rendered copy of the overlay, shown only when the boot script opts in. */
export function SignInLaunchBoot({ firstName }: { firstName?: string | null }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: LAUNCH_BOOT_SCRIPT }} />
      <div id={BOOT_ID} className="g-launch g-launch--boot" aria-hidden="true">
        <LaunchStage name={firstName} />
      </div>
    </>
  );
}

export function SignInLaunch({ firstName }: { firstName?: string | null }) {
  const [phase, setPhase] = useState<"idle" | "playing" | "leaving">("idle");
  const [offsetMs, setOffsetMs] = useState(0);
  const timers = useRef<number[]>([]);

  const clearTimers = () => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  };
  const release = () => {
    document.documentElement.removeAttribute("data-galago-launch");
    document.documentElement.removeAttribute("data-galago-launch-t0");
  };
  const dropBoot = () => document.getElementById(BOOT_ID)?.remove();

  useEffect(() => {
    let pending = false;
    let seen = false;
    try {
      pending = window.sessionStorage.getItem(LAUNCH_PENDING_KEY) === "1";
      seen = window.sessionStorage.getItem(LAUNCH_SEEN_KEY) === "1";
    } catch {
      /* ignore */
    }
    const url = new URL(window.location.href);
    const forced = url.searchParams.get("launch") === "1";
    if (forced) {
      url.searchParams.delete("launch");
      window.history.replaceState(window.history.state, "", url.toString());
    }
    try {
      window.sessionStorage.removeItem(LAUNCH_PENDING_KEY);
      window.sessionStorage.setItem(LAUNCH_SEEN_KEY, "1");
    } catch {
      /* ignore */
    }

    const shouldPlay = forced || pending || !seen;
    if (!shouldPlay || prefersReducedMotion()) {
      release();
      dropBoot();
      return;
    }

    const root = document.documentElement;
    root.setAttribute("data-galago-launch", "on");
    // Continue the timeline the boot overlay already started before hydration.
    const t0 = Number(root.getAttribute("data-galago-launch-t0"));
    const elapsed = t0 > 0 ? Math.max(0, performance.now() - t0) : 0;
    setOffsetMs(Math.round(elapsed));
    setPhase("playing");

    const leave = () => {
      release();
      setPhase("leaving");
      timers.current.push(window.setTimeout(() => setPhase("idle"), EXIT_MS));
    };
    timers.current.push(
      window.setTimeout(leave, Math.max(HOLD_MS - elapsed, 120))
    );

    const skip = () => {
      clearTimers();
      leave();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") skip();
    };
    window.addEventListener("keydown", onKey);
    // Hand off from the boot overlay once the live one has painted.
    const raf = requestAnimationFrame(() => dropBoot());

    return () => {
      window.removeEventListener("keydown", onKey);
      cancelAnimationFrame(raf);
      clearTimers();
      release();
      dropBoot();
    };
  }, []);

  if (phase === "idle") return null;

  function skipNow() {
    clearTimers();
    dropBoot();
    release();
    setPhase("leaving");
    timers.current.push(window.setTimeout(() => setPhase("idle"), EXIT_MS));
  }

  return (
    <div
      className="g-launch"
      style={{ ["--launch-sync" as string]: `${-offsetMs}ms` }}
      data-leaving={phase === "leaving" ? "true" : "false"}
      onPointerDown={skipNow}
      role="status"
      aria-live="polite"
    >
      <LaunchStage name={firstName} />
    </div>
  );
}
