"use client";

import { useEffect, useState } from "react";
import { featureTelegramEnabled } from "@/lib/product-flags";

type LinkStatus = {
  linked: boolean;
  username: string | null;
  bot_username: string | null;
};

const BOT_USERNAME = /^[A-Za-z0-9_]{5,32}$/;

export default function TelegramPage() {
  const enabled = featureTelegramEnabled();
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState<LinkStatus | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    async function loadStatus() {
      try {
        const response = await fetch("/api/telegram/link-code");
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load Telegram status");
        if (!cancelled) {
          setStatus({
            linked: Boolean(data.linked),
            username: typeof data.username === "string" ? data.username : null,
            bot_username:
              typeof data.bot_username === "string" ? data.bot_username : null,
          });
        }
      } catch (issue) {
        if (!cancelled) {
          setError(issue instanceof Error ? issue.message : "Could not load Telegram status");
        }
      }
    }
    void loadStatus();
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  async function createCode() {
    setLoading(true);
    setError(null);
    setCode(null);
    setCopied(false);
    try {
      const response = await fetch("/api/telegram/link-code", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create link code");
      setCode(data.code);
      setStatus((current) => ({
        linked: current?.linked ?? false,
        username: current?.username ?? null,
        bot_username:
          typeof data.bot_username === "string"
            ? data.bot_username
            : current?.bot_username ?? null,
      }));
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "Could not create link code");
    } finally {
      setLoading(false);
    }
  }

  async function copyCode() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(`/start ${code}`);
      setCopied(true);
    } catch {
      setError("Could not copy the command. Select and copy the code manually.");
    }
  }

  if (!enabled) {
    return (
      <section className="max-w-xl space-y-5 text-white">
        <h1 className="text-2xl font-black uppercase tracking-tight">Telegram bot</h1>
        <p className="text-sm text-white/70">Telegram is not available on this Galago site.</p>
      </section>
    );
  }

  const botUsername =
    status?.bot_username && BOT_USERNAME.test(status.bot_username)
      ? status.bot_username
      : null;
  const deepLink = code && botUsername ? `https://t.me/${botUsername}?start=${code}` : null;

  return (
    <section className="max-w-xl space-y-5 text-white">
      <div className="g-rise">
        <h1 className="text-2xl font-black uppercase tracking-tight">Telegram bot</h1>
        <p className="mt-2 text-sm text-white/70">
          Connect your Galago account to check your Naira wallet and place marketplace orders in Telegram.
          After linking, open the Galago app from the bot menu.
        </p>
      </div>

      <div className="space-y-4 rounded-[22px] bg-white p-5 text-[var(--ink)] shadow-[0_10px_30px_rgba(10,5,90,0.15)]">
        {status?.linked && (
          <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
            Connected
            {status.username ? ` as @${status.username}` : ""}. Generating a new code moves the bot to the Telegram account that uses it.
          </p>
        )}

        <ol className="list-inside list-decimal space-y-2 text-sm">
          <li>
            Start a private chat with the Galago bot
            {botUsername && (
              <>
                {" "}
                (
                <a
                  className="font-bold text-[var(--bl)] underline"
                  href={`https://t.me/${botUsername}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  @{botUsername}
                </a>
                )
              </>
            )}
            .
          </li>
          <li>Generate a one-time code and open it in Telegram, or send the /start command.</li>
          <li>The code expires in 10 minutes and can only be used once.</li>
        </ol>

        {error && (
          <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">
            {error}
          </p>
        )}

        {code && (
          <div className="rounded-xl border border-[var(--ink)]/15 bg-[var(--of)] p-4">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--mu)]">
              One-time link · expires in 10 minutes
            </p>
            <code className="block break-all text-sm">/start {code}</code>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={copyCode} className="btn-galago btn-galago-sm">
                {copied ? "Copied" : "Copy /start command"}
              </button>
              {deepLink && (
                <a
                  className="btn-galago btn-galago-sm"
                  href={deepLink}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open in Telegram
                </a>
              )}
            </div>
          </div>
        )}

        <button type="button" onClick={createCode} disabled={loading} className="btn-galago">
          {loading ? "Generating…" : code ? "Generate a new code" : "Generate link code"}
        </button>
      </div>
    </section>
  );
}
