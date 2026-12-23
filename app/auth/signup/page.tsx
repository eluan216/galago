"use client";

import { useState } from "react";
import { markSignInLaunchPending } from "@/components/SignInLaunch";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GalagoWordmark, GalagoMark } from "@/components/logo";
import { GoogleSignIn } from "@/components/GoogleSignIn";
import { PasswordChecklist } from "@/components/PasswordChecklist";
import { Turnstile, turnstileSiteKey } from "@/components/Turnstile";
import { checkPassword, MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
import { RESEND_CONFIRMATION_SENT } from "@/lib/auth/email";

export default function SignUpPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [botToken, setBotToken] = useState<string | null>(null);
  const [botAttempt, setBotAttempt] = useState(0);

  function requireTerms(): boolean {
    if (acceptedTerms) return true;
    setError("Accept the terms and privacy policy to create an account.");
    return false;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    if (!requireTerms()) {
      setLoading(false);
      return;
    }

    const strong = checkPassword(password);
    if (!strong.ok) {
      setError(strong.error || "Choose a stronger password.");
      setLoading(false);
      return;
    }

    if (turnstileSiteKey && !botToken) {
      setError("Complete the bot check.");
      setLoading(false);
      return;
    }

    let res: Response;
    try {
      res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          fullName,
          token: botToken,
          acceptedTerms,
        }),
      });
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
      setLoading(false);
      return;
    }

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      needsConfirmation?: boolean;
      error?: string;
    };

    if (!res.ok || !data.ok) {
      setError(data.error || "Could not create the account. Try again.");
      setBotToken(null);
      setBotAttempt((n) => n + 1);
      setLoading(false);
      return;
    }

    if (data.needsConfirmation) {
      setSuccess(true);
      setLoading(false);
      return;
    }

    markSignInLaunchPending();
    router.push("/dashboard");
    router.refresh();
  }

  async function handleResend() {
    setResendLoading(true);
    setResendMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/auth/resend-confirmation", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, token: botToken }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not send the confirmation email. Try again.");
        setBotToken(null);
        setBotAttempt((n) => n + 1);
        setResendLoading(false);
        return;
      }
      setResendMessage(RESEND_CONFIRMATION_SENT);
      setBotToken(null);
      setBotAttempt((n) => n + 1);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setResendLoading(false);
    }
  }

  if (success) {
    return (
      <main className="min-h-screen flex items-center justify-center px-4 py-10 bg-[var(--bl)]">
        <div className="w-full max-w-md text-center">
          <div className="glass-panel p-6 sm:p-8">
            <GalagoMark className="w-16 h-16 mx-auto mb-4" />
            <h1 className="text-xl font-black uppercase tracking-tight mb-2">
              Check your email
            </h1>
            <p className="text-white/70 text-sm">
              We sent a confirmation link to{" "}
              <strong className="text-white">{email}</strong>. Click it to
              activate your Galago wallet.
            </p>
            <p className="text-white/50 text-xs mt-3">
              Check spam / promotions. Link opens Galago (not localhost). The
              link expires after about an hour.
            </p>
            {error && (
              <div className="mt-4 p-3 rounded-xl bg-[var(--rel)]/15 border border-[var(--rel)]/40 text-[var(--rel)] text-sm">
                {error}
              </div>
            )}
            {resendMessage && (
              <p className="mt-4 text-sm text-[var(--li)]">{resendMessage}</p>
            )}
            {turnstileSiteKey && (
              <div className="mt-4">
                <Turnstile
                  key={botAttempt}
                  siteKey={turnstileSiteKey}
                  onToken={setBotToken}
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => void handleResend()}
              disabled={resendLoading}
              className="btn-galago w-full mt-6"
            >
              {resendLoading ? "Sending confirmation…" : "Resend confirmation"}
            </button>
            <p className="mt-4 text-sm text-white/60">
              Need a new link later?{" "}
              <Link
                href={`/auth/resend-confirmation?email=${encodeURIComponent(email)}`}
                className="text-[var(--li)] font-semibold hover:underline"
              >
                Resend confirmation
              </Link>
            </p>
            <Link
              href="/auth/signin"
              className="inline-block mt-6 text-[var(--li)] font-semibold hover:underline text-sm"
            >
              Back to sign in
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-10 bg-[var(--bl)]">
      <div className="w-full max-w-md">
        <div className="text-center mb-6 sm:mb-8">
          <Link href="/" className="inline-flex justify-center">
            <GalagoWordmark />
          </Link>
          <p className="mt-3 text-white/70 text-sm">Create your wallet</p>
        </div>

        <div className="glass-panel p-6 sm:p-8">
          {error && (
            <div className="mb-5 p-3 rounded-xl bg-[var(--rel)]/15 border border-[var(--rel)]/40 text-[var(--rel)] text-sm">
              {error}
            </div>
          )}

          <label className="mb-5 flex items-start gap-3 text-left text-sm text-white/80">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => {
                setAcceptedTerms(e.target.checked);
                if (e.target.checked) setError(null);
              }}
              className="mt-1 h-4 w-4 accent-[var(--li)]"
              required
            />
            <span>
              I agree to Galago&apos;s{" "}
              <Link
                href="/legal#terms"
                className="text-white underline underline-offset-2 hover:text-[var(--li)]"
              >
                Terms &amp; conditions
              </Link>{" "}
              and{" "}
              <Link
                href="/legal#privacy"
                className="text-white underline underline-offset-2 hover:text-[var(--li)]"
              >
                Privacy policy
              </Link>
              .
            </span>
          </label>

          <GoogleSignIn
            mode="signup"
            nextPath="/dashboard"
            disabled={!acceptedTerms}
            onDisabled={() => {
              requireTerms();
            }}
            onError={setError}
          />

          <div className="my-6 flex items-center gap-3">
            <div className="flex-1 h-px bg-white/20" />
            <span className="text-white/50 text-xs uppercase tracking-wide">
              or email
            </span>
            <div className="flex-1 h-px bg-white/20" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-sm text-white/70 mb-1.5 font-medium">
                Full name
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="w-full bg-white/10 border border-white/25 rounded-xl px-4 py-3 text-white placeholder:text-white/40 focus:outline-none focus:border-[var(--li)] transition"
                placeholder="Your name"
              />
            </div>

            <div>
              <label className="block text-sm text-white/70 mb-1.5 font-medium">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full bg-white/10 border border-white/25 rounded-xl px-4 py-3 text-white placeholder:text-white/40 focus:outline-none focus:border-[var(--li)] transition"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label className="block text-sm text-white/70 mb-1.5 font-medium">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={MIN_PASSWORD_LENGTH}
                autoComplete="new-password"
                className="w-full bg-white/10 border border-white/25 rounded-xl px-4 py-3 text-white placeholder:text-white/40 focus:outline-none focus:border-[var(--li)] transition"
                placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
              />
              <PasswordChecklist password={password} />
            </div>

            {turnstileSiteKey && (
              <Turnstile
                key={botAttempt}
                siteKey={turnstileSiteKey}
                onToken={setBotToken}
              />
            )}

            <button type="submit" disabled={loading} className="btn-galago w-full">
              {loading ? "Creating account…" : "Create account"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-white/70">
            Already have an account?{" "}
            <Link
              href="/auth/signin"
              className="text-[var(--li)] font-semibold hover:underline"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
