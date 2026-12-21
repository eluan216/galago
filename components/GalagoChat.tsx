"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Bot, ChevronDown, RotateCcw, Send, Sparkles } from "lucide-react";

type Sender = "user" | "gigi" | "grok_bot" | "admin";

type ChatMessage = {
  id: string;
  role: "bot" | "user";
  sender: Sender;
  text: string;
  createdAt?: string;
};

type ServerMessage = {
  id: string;
  role: string;
  sender: Sender;
  content: string;
  created_at: string;
};

type StoredSession = { sessionId: string; sessionToken: string };

const STORAGE_KEY = "galago_gigi_session_v1";
const POLL_INTERVAL_MS = 2500;
const POLL_TIMEOUT_MS = 90_000;

const GREETING: ChatMessage = {
  id: "greeting",
  role: "bot",
  sender: "gigi",
  text: "Hi, I’m Gigi. I can help you find services, fund your wallet, or track an order.",
};

const quickReplies = [
  "How do I fund my wallet?",
  "Check my order status",
  "eSIM & virtual numbers",
  "Talk to support",
];

function readStoredSession(): StoredSession | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (typeof parsed.sessionId === "string" && typeof parsed.sessionToken === "string") {
      return { sessionId: parsed.sessionId, sessionToken: parsed.sessionToken };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeStoredSession(session: StoredSession | null) {
  try {
    if (session) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function fromServer(messages: ServerMessage[]): ChatMessage[] {
  return messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({
      id: m.id,
      role: m.role === "user" ? "user" : "bot",
      sender: m.sender,
      text: m.content,
      createdAt: m.created_at,
    }));
}

/** True once a Grok Bot / admin reply exists after the latest user message. */
function hasBotFollowUp(messages: ServerMessage[]) {
  let lastUser = -1;
  messages.forEach((m, i) => {
    if (m.role === "user") lastUser = i;
  });
  if (lastUser === -1) return false;
  return messages.slice(lastUser + 1).some((m) => m.sender === "grok_bot" || m.sender === "admin");
}

export function GalagoChat() {
  const pathname = usePathname();
  const inDashboard = pathname?.startsWith("/dashboard") ?? false;

  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [waitingForBot, setWaitingForBot] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([GREETING]);
  const sessionRef = useRef<StoredSession | null>(null);
  const loadedRef = useRef(false);
  const pollTimer = useRef<number | null>(null);
  const pollDeadline = useRef(0);
  const endRef = useRef<HTMLDivElement>(null);

  const stopPolling = useCallback(() => {
    if (pollTimer.current !== null) {
      window.clearTimeout(pollTimer.current);
      pollTimer.current = null;
    }
    setWaitingForBot(false);
  }, []);

  const fetchSession = useCallback(async (): Promise<ServerMessage[] | null> => {
    const session = sessionRef.current;
    if (!session) return null;
    try {
      const params = new URLSearchParams(session);
      const res = await fetch(`/api/chat?${params.toString()}`, { cache: "no-store" });
      if (res.status === 404) {
        sessionRef.current = null;
        writeStoredSession(null);
        return null;
      }
      if (!res.ok) return null;
      const json = (await res.json()) as { messages?: ServerMessage[] };
      return json.messages ?? [];
    } catch {
      return null;
    }
  }, []);

  const startPolling = useCallback(() => {
    if (pollTimer.current !== null) window.clearTimeout(pollTimer.current);
    pollDeadline.current = Date.now() + POLL_TIMEOUT_MS;
    setWaitingForBot(true);

    const tick = async () => {
      pollTimer.current = null;
      const serverMessages = await fetchSession();
      if (serverMessages) {
        setMessages([GREETING, ...fromServer(serverMessages)]);
        if (hasBotFollowUp(serverMessages)) {
          setWaitingForBot(false);
          return;
        }
      }
      if (Date.now() >= pollDeadline.current) {
        setWaitingForBot(false);
        setMessages((current) => [
          ...current,
          {
            id: `timeout-${Date.now()}`,
            role: "bot",
            sender: "gigi",
            text: "This is taking a little longer than usual. Our support team will follow up here, or you can email support@galagong.com.",
          },
        ]);
        return;
      }
      pollTimer.current = window.setTimeout(tick, POLL_INTERVAL_MS);
    };

    pollTimer.current = window.setTimeout(tick, POLL_INTERVAL_MS);
  }, [fetchSession]);

  // Load saved session the first time the chat opens.
  useEffect(() => {
    if (!open || loadedRef.current) return;
    loadedRef.current = true;
    const stored = readStoredSession();
    if (!stored) return;
    sessionRef.current = stored;
    (async () => {
      const serverMessages = await fetchSession();
      if (serverMessages && serverMessages.length) {
        setMessages([GREETING, ...fromServer(serverMessages)]);
      }
    })();
  }, [open, fetchSession]);

  // Pause polling while closed; resume if still waiting when reopened.
  useEffect(() => {
    if (!open) {
      if (pollTimer.current !== null) {
        window.clearTimeout(pollTimer.current);
        pollTimer.current = null;
      }
    } else if (waitingForBot && pollTimer.current === null && sessionRef.current) {
      startPolling();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    return () => {
      if (pollTimer.current !== null) window.clearTimeout(pollTimer.current);
    };
  }, []);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [open, messages, typing, waitingForBot]);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim().slice(0, 1500);
    if (!trimmed || typing) return;

    stopPolling();
    setMessages((current) => [
      ...current,
      { id: `local-${Date.now()}`, role: "user", sender: "user", text: trimmed },
    ]);
    setInput("");
    setTyping(true);

    const post = async (withSession: boolean) => {
      const session = withSession ? sessionRef.current : null;
      return fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(session ?? {}),
          message: trimmed,
          pagePath: window.location.pathname,
        }),
      });
    };

    try {
      let res = await post(true);
      if (res.status === 404 && sessionRef.current) {
        sessionRef.current = null;
        writeStoredSession(null);
        res = await post(false);
      }
      const json = (await res.json().catch(() => ({}))) as {
        sessionId?: string;
        sessionToken?: string;
        reply?: string | null;
        pendingBotReply?: boolean;
        webhookFailed?: boolean;
        escalated?: boolean;
        messages?: ServerMessage[];
        error?: string;
      };

      if (!res.ok) {
        setMessages((current) => [
          ...current,
          {
            id: `error-${Date.now()}`,
            role: "bot",
            sender: "gigi",
            text: json.error || "Sorry, I couldn't send that right now. Please try again in a moment.",
          },
        ]);
        return;
      }

      if (json.sessionId && json.sessionToken) {
        sessionRef.current = { sessionId: json.sessionId, sessionToken: json.sessionToken };
        writeStoredSession(sessionRef.current);
      }

      if (json.messages) {
        setMessages([GREETING, ...fromServer(json.messages)]);
      } else if (json.reply) {
        setMessages((current) => [
          ...current,
          { id: `reply-${Date.now()}`, role: "bot", sender: "gigi", text: json.reply as string },
        ]);
      }

      if (json.pendingBotReply) {
        startPolling();
      } else if (json.webhookFailed || (!json.reply && json.escalated !== false && !json.messages?.some((m) => m.sender !== "user"))) {
        setMessages((current) => [
          ...current,
          {
            id: `unavailable-${Date.now()}`,
            role: "bot",
            sender: "gigi",
            text: "I couldn't reach our support team just now. Please try again shortly or email support@galagong.com.",
          },
        ]);
      }
    } catch {
      setMessages((current) => [
        ...current,
        {
          id: `error-${Date.now()}`,
          role: "bot",
          sender: "gigi",
          text: "Sorry, I couldn't reach Galago right now. Please check your connection and try again.",
        },
      ]);
    } finally {
      setTyping(false);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendMessage(input);
  };

  const newChat = () => {
    stopPolling();
    sessionRef.current = null;
    writeStoredSession(null);
    setMessages([GREETING]);
    setInput("");
  };

  const position = inDashboard
    ? "bottom-[calc(96px+env(safe-area-inset-bottom))] right-4 md:bottom-7 md:right-7"
    : "bottom-5 right-5 sm:bottom-7 sm:right-7";

  const hasUserMessages = messages.some((m) => m.role === "user");

  return (
    <div className={`fixed z-50 ${position}`}>
      {open && (
        <section
          role="dialog"
          aria-label="Galago chat"
          aria-modal="false"
          className={`g-chat-in absolute bottom-[78px] right-0 flex w-[calc(100vw-32px)] max-w-[390px] flex-col overflow-hidden rounded-[24px] border-2 border-[var(--ink)] bg-white text-[var(--ink)] shadow-[0_18px_50px_rgba(10,5,90,0.38)] ${
            inDashboard
              ? "h-[min(580px,calc(100vh-210px))] md:h-[min(580px,calc(100vh-120px))]"
              : "h-[min(580px,calc(100vh-120px))]"
          }`}
        >
          <header className="flex items-center gap-3 border-b-2 border-[var(--ink)] bg-[var(--bl)] px-4 py-3 text-white">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 border-[var(--ink)] bg-[var(--li)] text-[var(--ink)]">
              <Bot size={21} strokeWidth={2.5} />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-black uppercase tracking-wide">Gigi</h2>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#e7e5ff]">
                <span className="h-2 w-2 rounded-full bg-[var(--li)]" />
                Galago assistant
              </p>
            </div>
            {hasUserMessages && (
              <button
                type="button"
                onClick={newChat}
                className="flex h-9 items-center gap-1.5 rounded-full border border-white/30 px-3 text-xs font-bold transition hover:bg-white/15"
                aria-label="Start a new chat"
              >
                <RotateCcw size={14} />
                New chat
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="grid h-9 w-9 place-items-center rounded-full border border-white/30 transition hover:bg-white/15"
              aria-label="Close chat"
            >
              <ChevronDown size={20} />
            </button>
          </header>

          <div className="flex-1 overflow-y-auto bg-[var(--of)] px-4 py-4">
            <div className="mb-4 flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.08em] text-[var(--mu)]">
              <Sparkles size={13} className="text-[var(--bl)]" />
              Galago help
            </div>

            <div className="space-y-3" aria-live="polite">
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={`g-msg-in flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[82%] whitespace-pre-wrap rounded-2xl px-3.5 py-3 text-[13px] leading-relaxed ${
                      message.role === "user"
                        ? "rounded-br-md bg-[var(--bl)] text-white"
                        : "rounded-bl-md border border-[var(--ink)]/10 bg-white shadow-[0_3px_12px_rgba(15,11,59,0.06)]"
                    }`}
                  >
                    {(message.sender === "grok_bot" || message.sender === "admin") && (
                      <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.08em] text-[var(--bl)]">
                        Galago support
                      </span>
                    )}
                    {message.text}
                  </div>
                </div>
              ))}
              {typing && (
                <div className="flex justify-start">
                  <div className="flex gap-1 rounded-2xl rounded-bl-md bg-white px-4 py-3 shadow-[0_3px_12px_rgba(15,11,59,0.06)]">
                    {[0, 1, 2].map((dot) => (
                      <span
                        key={dot}
                        className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--bl)]"
                        style={{ animationDelay: `${dot * 150}ms` }}
                      />
                    ))}
                  </div>
                </div>
              )}
              {waitingForBot && !typing && (
                <div className="flex justify-start">
                  <div className="flex items-center gap-2 rounded-full border border-[var(--bl)]/30 bg-white px-3 py-1.5 text-[11px] font-bold text-[var(--bl)] shadow-[0_3px_12px_rgba(15,11,59,0.06)]">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--bl)]" />
                    Gigi is checking on that…
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>

            {!hasUserMessages && (
              <div className="mt-4 flex flex-wrap gap-2">
                {quickReplies.map((reply) => (
                  <button
                    key={reply}
                    type="button"
                    onClick={() => void sendMessage(reply)}
                    className="g-press rounded-full border border-[var(--bl)] bg-white px-3 py-2 text-xs font-bold text-[var(--bl)] hover:bg-[var(--li)] hover:text-[var(--ink)]"
                  >
                    {reply}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-[var(--ink)]/10 bg-white p-3">
            <form onSubmit={submit} className="flex items-center gap-2">
              <label htmlFor="galago-chat-input" className="sr-only">
                Ask Galago
              </label>
              <input
                id="galago-chat-input"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="Ask Gigi anything..."
                autoComplete="off"
                maxLength={1500}
                className="h-11 min-w-0 flex-1 rounded-full border-2 border-[var(--ink)]/15 px-4 text-sm outline-none transition placeholder:text-[var(--mu)] focus:border-[var(--bl)]"
              />
              <button
                type="submit"
                disabled={!input.trim() || typing}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 border-[var(--ink)] bg-[var(--li)] text-[var(--ink)] shadow-[0_3px_0_var(--ink)] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50"
                aria-label="Send message"
              >
                <Send size={18} strokeWidth={2.5} />
              </button>
            </form>
            <Link
              href="/dashboard"
              className="mt-2 block text-center text-[11px] font-bold text-[var(--mu)] hover:text-[var(--bl)]"
            >
              Open Galago dashboard
            </Link>
          </div>
        </section>
      )}

      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className="g-gigi-launcher group relative flex h-[62px] items-center gap-2.5 rounded-full border-2 border-[var(--ink)] bg-[var(--li)] px-3.5 text-[var(--ink)] shadow-[0_7px_0_var(--ink),0_12px_28px_rgba(10,5,90,0.32)] transition hover:-translate-y-1 hover:shadow-[0_9px_0_var(--ink),0_16px_32px_rgba(10,5,90,0.32)]"
        aria-label={open ? "Close Galago chat" : "Open Galago chat"}
        aria-expanded={open}
      >
        <span className="relative grid h-10 w-10 place-items-center rounded-full border-2 border-[var(--ink)] bg-white">
          {open ? <ChevronDown size={21} /> : <Bot size={22} strokeWidth={2.5} />}
          {!open && (
            <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-[var(--li)] bg-[var(--bl)]" />
          )}
        </span>
        <span className="hidden pr-1 text-left sm:block">
          <span className="block text-[10px] font-black uppercase tracking-[0.12em] opacity-70">
            Need help?
          </span>
          <span className="block text-sm font-black">Chat with Gigi</span>
        </span>
      </button>
    </div>
  );
}
