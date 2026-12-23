"use client";

import { Suspense, useState } from "react";
import { markSignInLaunchPending } from "@/components/SignInLaunch";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { safeNextPath } from "@/lib/auth/google";
import { EMAIL_UNCONFIRMED_CODE } from "@/lib/auth/errors";
import { GalagoWordmark } from "@/components/logo";
import { GoogleSignIn } from "@/components/GoogleSignIn";
import { Turnstile, turnstileSiteKey } from "@/components/Turnstile";

function callbackErrorMessage(code: string | null): string | null {
  switch (code) {
    case "auth":
      return "Sign-in failed. Try again or use Google.";
    case "invite":
      return "This invitation link is invalid or has expired. Ask for a new invite, or sign in if you already have an account.";
    case "config":
      return "Platform setup is incomplete. Contact the administrator.";
    case "session":
      return "Your session expired. Sign in again.";
    default:
      return null;
  }
}

function SignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNextPath(searchParams.get("next"));
  const authError = searchParams.get("error");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    callbackErrorMessage(authError)
  );
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [botToken, setBotToken] = useState<string | null>(null);
  const [botAttempt, setBotAttempt] = useState(0);

  const magicLinkHref =
    next !== "/dashboard"
      ? `/auth/magic-link?next=${encodeURIComponent(next)}`
      : "/auth/magic-link";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNeedsConfirmation(false);

    if (turnstileSiteKey && !botToken) {
      setError("Complete the bot check.");
      setLoading(false);
      return;
    }

    let res: Response;
    try {
      res = await fetch("/api/auth/signin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password, token: botToken }),
      });
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
      setLoading(false);
      return;
    }

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      code?: string;
    };

    if (!res.ok || !data.ok) {
      setError(data.error || "Sign-in failed. Try again.");
      setNeedsConfirmation(data.code === EMAIL_UNCONFIRMED_CODE);
      setBotToken(null);
      setBotAttempt((n) => n + 1);
      setLoading(false);
      return;
    }

    markSignInLaunchPending();
    router.push(next);
    router.refresh();
  }

  return (
    <>
      <div className="glass-panel p-6 sm:p-8">
        {error && (
          <div className="mb-5 p-3 rounded-xl bg-[var(--rel)]/15 border border-[var(--rel)]/40 text-[var(--rel)] text-sm">
            {error}
            {needsConfirmation && (
              <p className="mt-2">
                <Link
                  href={`/auth/resend-confirmation?email=${encodeURIComponent(email)}`}
                  className="text-[var(--li)] font-semibold hover:underline"
                >
                  Resend confirmation email
                </Link>
              </p>
            )}
          </div>
        )}

        <GoogleSignIn mode="signin" nextPath={next} onError={setError} />

        <div className="my-6 flex items-center gap-3">
          <div className="flex-1 h-px bg-white/20" />
          <span className="text-white/50 text-xs uppercase tracking-wide">
            or email
          </span>
          <div className="flex-1 h-px bg-white/20" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="signin-email"
              className="block text-sm text-white/70 mb-1.5 font-medium"
            >
              Email
            </label>
            <input
              id="signin-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full bg-white/10 border border-white/25 rounded-xl px-4 py-3 text-white placeholder:text-white/40 focus:outline-none focus:border-[var(--li)] transition"
              placeholder="you@example.com"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="signin-password"
                className="block text-sm text-white/70 font-medium"
              >
                Password
              </label>
              <Link
                href="/auth/forgot-password"
                className="text-sm text-[var(--li)] font-semibold hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <input
              id="signin-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full bg-white/10 border border-white/25 rounded-xl px-4 py-3 text-white placeholder:text-white/40 focus:outline-none focus:border-[var(--li)] transition"
              placeholder="••••••••"
            />
          </div>

          {turnstileSiteKey && (
            <Turnstile
              key={botAttempt}
              siteKey={turnstileSiteKey}
              onToken={setBotToken}
            />
          )}

          <button type="submit" disabled={loading} className="btn-galago w-full">
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-white/70">
          Don&apos;t have an account?{" "}
          <Link
            href="/auth/signup"
            className="text-[var(--li)] font-semibold hover:underline"
          >
            Sign up
          </Link>
        </p>
      </div>

      <p className="mt-5 text-center text-sm text-white/60">
        Prefer no password?{" "}
        <Link
          href={magicLinkHref}
          className="text-white/85 font-semibold hover:text-[var(--li)] hover:underline"
        >
          Sign in with an email link
        </Link>
      </p>

      <p className="mt-3 text-center text-[11px] leading-relaxed text-white/40">
        By signing in you agree to Galago&apos;s{" "}
        <Link
          href="/legal#terms"
          className="text-white/70 underline underline-offset-2 hover:text-[var(--li)]"
        >
          Terms &amp; conditions
        </Link>{" "}
        and{" "}
        <Link
          href="/legal#privacy"
          className="text-white/70 underline underline-offset-2 hover:text-[var(--li)]"
        >
          Privacy policy
        </Link>
        .
      </p>
    </>
  );
}

export default function SignInPage() {
  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-10 bg-[var(--bl)]">
      <div className="w-full max-w-md">
        <div className="text-center mb-6 sm:mb-8">
          <Link href="/" className="inline-flex justify-center">
            <GalagoWordmark />
          </Link>
          <p className="mt-3 text-white/70 text-sm">Sign in to your wallet</p>
        </div>

        <Suspense
          fallback={
            <div className="text-center text-white/60">Loading…</div>
          }
        >
          <SignInForm />
        </Suspense>
      </div>
    </main>
  );
}
