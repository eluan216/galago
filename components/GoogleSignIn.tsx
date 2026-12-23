"use client";

import { useEffect, useRef, useState } from "react";
import { markSignInLaunchPending } from "@/components/SignInLaunch";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  GOOGLE_GIS_SCRIPT_SRC,
  type GoogleAuthMode,
  createGoogleNonce,
  googleButtonLabel,
  googleButtonText,
  googleFailureMessage,
  googleIdentityClientId,
  googleOAuthRedirectTo,
  googlePendingLabel,
  publicAuthError,
  safeNextPath,
  shouldPromptGoogleOneTap,
} from "@/lib/auth/google";
import { GoogleButton } from "@/components/GoogleButton";

type GoogleCredentialResponse = { credential?: string };

type GoogleIdApi = {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    nonce: string;
    context: GoogleAuthMode;
    ux_mode: "popup";
    auto_select: boolean;
    cancel_on_tap_outside: boolean;
    itp_support: boolean;
    use_fedcm_for_prompt: boolean;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      type: "standard";
      theme: "outline";
      size: "large";
      shape: "pill";
      text: "signin_with" | "signup_with";
      logo_alignment: "left";
      width: number;
      click_listener: () => void;
    }
  ) => void;
  prompt: () => void;
  cancel: () => void;
};

type Phase = "loading" | "ready" | "signing-in" | "fallback";

function googleId(): GoogleIdApi | null {
  const candidate = (
    window as Window & { google?: { accounts?: { id?: GoogleIdApi } } }
  ).google?.accounts?.id;
  return candidate ?? null;
}

let scriptPromise: Promise<void> | null = null;

function loadGoogleScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Google sign-in failed to load"));
  }
  if (googleId()) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const fail = () => {
      scriptPromise = null;
      reject(new Error("Google sign-in failed to load"));
    };
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GOOGLE_GIS_SCRIPT_SRC}"]`
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", fail, { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = GOOGLE_GIS_SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return scriptPromise;
}

function GoogleOAuthButton({
  mode,
  nextPath,
  onError,
  disabled = false,
  onDisabled,
}: {
  mode: GoogleAuthMode;
  nextPath: string;
  onError: (message: string | null) => void;
  disabled?: boolean;
  onDisabled?: () => void;
}) {
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    if (busy) return;
    if (disabled) {
      onDisabled?.();
      return;
    }
    setBusy(true);
    onError(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: googleOAuthRedirectTo(window.location.origin, nextPath),
          queryParams: { access_type: "offline", prompt: "consent" },
        },
      });
      if (error) {
        onError(publicAuthError(error.message));
        setBusy(false);
      }
    } catch (err) {
      onError(googleFailureMessage(err));
      setBusy(false);
    }
  }

  return (
    <GoogleButton
      onClick={() => {
        void handleClick();
      }}
      label={busy ? googlePendingLabel(mode) : googleButtonLabel(mode)}
      disabled={busy || disabled}
    />
  );
}

function GoogleIdentityButton({
  clientId,
  mode,
  nextPath,
  onError,
  disabled = false,
  onDisabled,
}: {
  clientId: string;
  mode: GoogleAuthMode;
  nextPath: string;
  onError: (message: string | null) => void;
  disabled?: boolean;
  onDisabled?: () => void;
}) {
  const router = useRouter();
  const hostRef = useRef<HTMLDivElement>(null);
  const nextPathRef = useRef(nextPath);
  const onErrorRef = useRef(onError);
  const disabledRef = useRef(disabled);
  const onDisabledRef = useRef(onDisabled);
  const rawNonce = useRef<string | null>(null);
  const pending = useRef(false);
  const [phase, setPhase] = useState<Phase>("loading");

  nextPathRef.current = nextPath;
  onErrorRef.current = onError;
  disabledRef.current = disabled;
  onDisabledRef.current = onDisabled;

  useEffect(() => {
    let cancelled = false;
    const host = hostRef.current;
    let paintedWidth = -1;
    let observer: ResizeObserver | null = null;
    const gisHolder: { current: GoogleIdApi | null } = { current: null };

    function paint(gis: GoogleIdApi) {
      if (cancelled || !host) return;
      const width = Math.min(400, Math.floor(host.getBoundingClientRect().width));
      if (width < 120 || width === paintedWidth) return;
      paintedWidth = width;
      host.replaceChildren();
      gis.renderButton(host, {
        type: "standard",
        theme: "outline",
        size: "large",
        shape: "pill",
        text: googleButtonText(mode),
        logo_alignment: "left",
        width,
        click_listener: () => {
          if (disabledRef.current) {
            onDisabledRef.current?.();
            return;
          }
          onErrorRef.current(null);
        },
      });
    }

    async function arm(gis: GoogleIdApi, promptOneTap: boolean) {
      const { nonce, hashedNonce } = await createGoogleNonce();
      if (cancelled) return;
      rawNonce.current = nonce;
      gis.initialize({
        client_id: clientId,
        callback: (response) => {
          void complete(response);
        },
        nonce: hashedNonce,
        context: mode,
        ux_mode: "popup",
        auto_select: false,
        cancel_on_tap_outside: true,
        itp_support: true,
        use_fedcm_for_prompt: true,
      });
      paintedWidth = -1;
      paint(gis);
      if (
        promptOneTap &&
        !disabledRef.current &&
        shouldPromptGoogleOneTap(window.innerWidth)
      ) {
        gis.prompt();
      }
    }

    async function complete(response: GoogleCredentialResponse) {
      if (cancelled || pending.current) return;
      if (disabledRef.current) {
        onDisabledRef.current?.();
        return;
      }
      const token = response.credential;
      const nonce = rawNonce.current;
      const gis = gisHolder.current;
      if (!token || !nonce || !gis) {
        onErrorRef.current("Google did not return a sign-in token. Try again.");
        return;
      }
      pending.current = true;
      setPhase("signing-in");
      onErrorRef.current(null);
      try {
        const supabase = createClient();
        const { error } = await supabase.auth.signInWithIdToken({
          provider: "google",
          token,
          nonce,
        });
        if (cancelled) return;
        if (error) {
          onErrorRef.current(publicAuthError(error.message));
          pending.current = false;
          setPhase("ready");
          await arm(gis, false);
          return;
        }
        markSignInLaunchPending();
        router.push(safeNextPath(nextPathRef.current));
        router.refresh();
      } catch (err) {
        if (cancelled) return;
        onErrorRef.current(googleFailureMessage(err));
        pending.current = false;
        setPhase("ready");
        if (gisHolder.current) await arm(gisHolder.current, false);
      }
    }

    loadGoogleScript()
      .then(async () => {
        if (cancelled || !host) return;
        const gis = googleId();
        if (!gis) throw new Error("Google sign-in failed to load");
        gisHolder.current = gis;
        await arm(gis, true);
        if (cancelled) return;
        setPhase("ready");
        observer = new ResizeObserver(() => paint(gis));
        observer.observe(host);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (!cancelled) paint(gis);
          });
        });
      })
      .catch(() => {
        if (cancelled) return;
        setPhase("fallback");
        onErrorRef.current(
          "Google's sign-in button could not load. Use the button below, or email."
        );
      });

    return () => {
      cancelled = true;
      observer?.disconnect();
      gisHolder.current?.cancel();
    };
  }, [clientId, mode, router]);

  if (phase === "fallback") {
    return (
      <GoogleOAuthButton
        mode={mode}
        nextPath={nextPath}
        onError={onError}
        disabled={disabled}
        onDisabled={onDisabled}
      />
    );
  }

  return (
    <div aria-busy={phase === "signing-in"}>
      <div className="relative min-h-12 w-full">
        {disabled && (
          <button
            type="button"
            className="absolute inset-0 z-10 cursor-pointer bg-transparent"
            aria-label="Accept the terms to continue with Google"
            onClick={() => onDisabled?.()}
          />
        )}
        <div
          ref={hostRef}
          className={`flex w-full justify-center ${
            phase === "loading" ? "invisible absolute inset-x-0 top-0" : ""
          } ${phase === "signing-in" ? "pointer-events-none opacity-60" : ""}`}
        />
        {phase === "loading" && (
          <GoogleButton
            onClick={() => undefined}
            label="Loading Google…"
            disabled
          />
        )}
      </div>
      {phase === "signing-in" && (
        <p role="status" className="mt-3 text-center text-sm text-white/70">
          {googlePendingLabel(mode)}
        </p>
      )}
    </div>
  );
}

export function GoogleSignIn({
  mode,
  nextPath,
  onError,
  disabled = false,
  onDisabled,
}: {
  mode: GoogleAuthMode;
  nextPath: string;
  onError: (message: string | null) => void;
  disabled?: boolean;
  onDisabled?: () => void;
}) {
  const clientId = googleIdentityClientId();
  if (!clientId) {
    return (
      <GoogleOAuthButton
        mode={mode}
        nextPath={nextPath}
        onError={onError}
        disabled={disabled}
        onDisabled={onDisabled}
      />
    );
  }
  return (
    <GoogleIdentityButton
      clientId={clientId}
      mode={mode}
      nextPath={nextPath}
      onError={onError}
      disabled={disabled}
      onDisabled={onDisabled}
    />
  );
}
