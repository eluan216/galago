"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GalagoWordmark } from "@/components/logo";
import { PasswordChecklist } from "@/components/PasswordChecklist";
import { checkPassword, MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
import { createClient } from "@/lib/supabase/client";

type SessionState = "loading" | "ready" | "missing" | "config";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [sessionState, setSessionState] = useState<SessionState>("loading");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    try {
      const supabase = createClient();
      void supabase.auth.getUser().then(({ data }) => {
        if (cancelled) return;
        setSessionState(data.user ? "ready" : "missing");
      });
    } catch {
      setSessionState("config");
    }
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const strong = checkPassword(password);
    if (!strong.ok) {
      setError(strong.error || "Choose a stronger password.");
      setLoading(false);
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      setLoading(false);
      return;
    }

    let res: Response;
    try {
      res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password, confirmPassword }),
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
      setError(data.error || "Could not update the password. Try again.");
      setLoading(false);
      return;
    }

    router.push("/dashboard");
    router.refresh();
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-10 bg-[var(--bl)]">
      <div className="w-full max-w-md">
        <div className="text-center mb-6 sm:mb-8">
          <Link href="/" className="inline-flex justify-center">
            <GalagoWordmark />
          </Link>
          <p className="mt-3 text-white/70 text-sm">Set your password</p>
        </div>

        <div className="glass-panel p-6 sm:p-8">
          {sessionState === "loading" && (
            <p className="text-center text-white/60 text-sm">Checking your link…</p>
          )}

          {sessionState === "config" && (
            <p className="text-white/70 text-sm">
              Platform setup is incomplete. Contact the administrator.
            </p>
          )}

          {sessionState === "missing" && (
            <>
              <p className="text-white/70 text-sm">
                This link is invalid or has expired. Request a new password
                reset, or ask for a new invitation if you were invited.
              </p>
              <p className="mt-6 text-center text-sm">
                <Link
                  href="/auth/forgot-password"
                  className="text-[var(--li)] font-semibold hover:underline"
                >
                  Request a new reset link
                </Link>
              </p>
              <p className="mt-3 text-center text-sm text-white/60">
                <Link
                  href="/auth/signin"
                  className="text-white/80 font-semibold hover:text-[var(--li)] hover:underline"
                >
                  Back to sign in
                </Link>
              </p>
            </>
          )}

          {sessionState === "ready" && (
            <>
              {error && (
                <div className="mb-4 p-3 rounded-xl bg-[var(--rel)]/15 border border-[var(--rel)]/40 text-[var(--rel)] text-sm">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-5">
                <div>
                  <label
                    htmlFor="reset-password"
                    className="block text-sm text-white/70 mb-1.5 font-medium"
                  >
                    New password
                  </label>
                  <input
                    id="reset-password"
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

                <div>
                  <label
                    htmlFor="reset-password-confirm"
                    className="block text-sm text-white/70 mb-1.5 font-medium"
                  >
                    Confirm password
                  </label>
                  <input
                    id="reset-password-confirm"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    className="w-full bg-white/10 border border-white/25 rounded-xl px-4 py-3 text-white placeholder:text-white/40 focus:outline-none focus:border-[var(--li)] transition"
                    placeholder="Re-enter the new password"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-galago w-full"
                >
                  {loading ? "Saving password…" : "Save new password"}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
