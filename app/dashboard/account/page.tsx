"use client";

import { useState } from "react";
import { PasswordChecklist } from "@/components/PasswordChecklist";
import { useDashboardLanguage } from "@/components/DashboardLanguageProvider";
import { translate } from "@/lib/dashboard-language";
import { checkPassword, MIN_PASSWORD_LENGTH } from "@/lib/auth/password";

const inputClass =
  "w-full bg-[var(--of)] border-2 border-[var(--ink)]/15 rounded-xl px-3.5 py-2.5 text-[14px] text-[var(--ink)] placeholder:text-[var(--mu)] focus:outline-none focus:border-[var(--bl)] transition";

export default function AccountPage() {
  const locale = useDashboardLanguage();
  const t = (source: string) => translate(locale, source);
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);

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

    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ currentPassword, password, confirmPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not update the password. Try again.");
        setLoading(false);
        return;
      }
      setCurrentPassword("");
      setPassword("");
      setConfirmPassword("");
      setMessage("Password updated.");
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="pt-6 g-rise">
      <h1 className="text-2xl font-black uppercase tracking-tight">{t("Account")}</h1>
      <p className="mt-2 text-white/70 text-sm">
        {t("Change the password for this Galago account.")}
      </p>

      <div className="g-rise mt-6 bg-white text-[var(--ink)] rounded-[22px] p-5 sm:p-6 shadow-[0_10px_30px_rgba(10,5,90,0.15)] max-w-lg">
        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
            {error}
          </div>
        )}
        {message && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
            {message}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="current-password">
              {t("Current password")}
            </label>
            <input
              id="current-password"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
              autoComplete="current-password"
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="new-password">
              {t("New password")}
            </label>
            <input
              id="new-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={MIN_PASSWORD_LENGTH}
              autoComplete="new-password"
              className={inputClass}
            />
            <PasswordChecklist password={password} tone="light" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="confirm-password">
              {t("Confirm new password")}
            </label>
            <input
              id="confirm-password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={MIN_PASSWORD_LENGTH}
              autoComplete="new-password"
              className={inputClass}
            />
          </div>
          <button type="submit" disabled={loading} className="btn-galago">
            {loading ? t("Saving…") : t("Update password")}
          </button>
        </form>
      </div>
    </div>
  );
}
