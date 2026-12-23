"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { GalagoMark, GalagoWordmark } from "@/components/logo";
import { Turnstile, turnstileSiteKey } from "@/components/Turnstile";
import { RESEND_CONFIRMATION_SENT } from "@/lib/auth/email";

function ResendConfirmationForm() {
  const searchParams = useSearchParams();
  const expired = searchParams.get("error") === "expired";
  const presetEmail = searchParams.get("email") || "";

  const [email, setEmail] = useState(presetEmail);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    expired
      ? "That confirmation link is invalid or has expired. Request a new one."
      : null
  );
  const [sent, setSent] = useState(false);
  const [botToken, setBotToken] = useState<string | null>(null);
  const [botAttempt, setBotAttempt] = useState(0);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    if (turnstileSiteKey && !botToken) {
      setError("Complete the bot check.");
      setLoading(false);
      return;
    }

    let res: Response;
    try {
      res = await fetch("/api/auth/resend-confirmation", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, token: botToken }),
      });
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
      setLoading(false);
      return;
    }

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
    };

    if (!res.ok || !data.ok) {
      setError(data.error || "Could not send the confirmation email. Try again.");
      setBotToken(null);
      setBotAttempt((n) => n + 1);
      setLoading(false);
      return;
    }

    setSent(true);
    setLoading(false);
  }

  if (sent) {
    return (
      <div className="glass-panel p-6 sm:p-8 text-center">
        <GalagoMark className="w-16 h-16 mx-auto mb-4" />
        <h1 className="text-xl font-black uppercase tracking-tight mb-2">
          Check your email
        </h1>
        <p className="text-white/70 text-sm">{RESEND_CONFIRMATION_SENT}</p>
        <p className="text-white/50 text-xs mt-3">
          Check spam / promotions. The link opens Galago and expires after a
          short time.
        </p>
        <Link
          href="/auth/signin"
          className="inline-block mt-6 text-[var(--li)] font-semibold hover:underline text-sm"
        >
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="glass-panel p-6 sm:p-8">
      {error && (
        <div className="mb-5 p-3 rounded-xl bg-[var(--rel)]/15 border border-[var(--rel)]/40 text-[var(--rel)] text-sm">
          {error}
          {expired && (
            <p className="mt-2 text-white/80">
              Enter the email you used to sign up and we will send a new
              confirmation link.
            </p>
          )}
        </div>
      )}

      <p className="text-white/70 text-sm mb-5">
        Enter the email you used to sign up. We will send a new confirmation
        link if the account still needs to be activated.
      </p>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label
            htmlFor="resend-email"
            className="block text-sm text-white/70 mb-1.5 font-medium"
          >
            Email
          </label>
          <input
            id="resend-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="w-full bg-white/10 border border-white/25 rounded-xl px-4 py-3 text-white placeholder:text-white/40 focus:outline-none focus:border-[var(--li)] transition"
            placeholder="you@example.com"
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
          {loading ? "Sending confirmation…" : "Resend confirmation"}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-white/70">
        Already confirmed?{" "}
        <Link
          href="/auth/signin"
          className="text-[var(--li)] font-semibold hover:underline"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}

export default function ResendConfirmationPage() {
  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-10 bg-[var(--bl)]">
      <div className="w-full max-w-md">
        <div className="text-center mb-6 sm:mb-8">
          <Link href="/" className="inline-flex justify-center">
            <GalagoWordmark />
          </Link>
          <p className="mt-3 text-white/70 text-sm">Resend confirmation email</p>
        </div>

        <Suspense
          fallback={<div className="text-center text-white/60">Loading…</div>}
        >
          <ResendConfirmationForm />
        </Suspense>
      </div>
    </main>
  );
}
