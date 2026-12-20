import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  GIGI_SYSTEM_PROMPT,
  extractEscalation,
  safeTokenEqual,
  sendGigiWebhook,
  shouldEscalateHeuristic,
} from "@/lib/gigi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_MESSAGE = 1500;
const CONTEXT_MESSAGES = 14;
const RATE_LIMIT_COUNT = 20;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const NO_STORE = { "Cache-Control": "private, no-store" };

type SessionRow = {
  id: string;
  session_token: string;
  user_id: string | null;
  user_email: string | null;
  user_name: string | null;
  page_path: string | null;
  status: string;
  needs_human: boolean;
  updated_at: string;
};

type MessageRow = {
  id: string;
  role: string;
  sender: string;
  content: string;
  created_at: string;
};

const SESSION_COLS = "id, session_token, user_id, user_email, user_name, page_path, status, needs_human, updated_at";
const MESSAGE_COLS = "id, role, sender, content, created_at";

function publicSession(s: SessionRow) {
  return { id: s.id, status: s.status, needs_human: s.needs_human, updated_at: s.updated_at };
}

async function loadSession(admin: ReturnType<typeof createAdminClient>, sessionId: unknown, sessionToken: unknown) {
  if (typeof sessionId !== "string" || typeof sessionToken !== "string") return null;
  if (!UUID_RE.test(sessionId) || !sessionToken || sessionToken.length > 128) return null;
  const { data } = await admin.from("support_sessions").select(SESSION_COLS).eq("id", sessionId).maybeSingle();
  if (!data) return null;
  const session = data as SessionRow;
  if (!safeTokenEqual(session.session_token, sessionToken)) return null;
  return session;
}

async function loadMessages(admin: ReturnType<typeof createAdminClient>, sessionId: string, limit?: number) {
  let query = admin
    .from("support_messages")
    .select(MESSAGE_COLS)
    .eq("session_id", sessionId)
    .order("created_at", { ascending: false });
  query = query.limit(limit ?? 200);
  const { data } = await query;
  return ((data ?? []) as MessageRow[]).slice().reverse();
}

async function getSignedInUser() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name, email")
      .eq("id", user.id)
      .maybeSingle();
    const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
    const name =
      profile?.full_name ||
      (typeof meta.full_name === "string" && meta.full_name) ||
      (typeof meta.name === "string" && meta.name) ||
      null;
    return { id: user.id, email: profile?.email || user.email || null, name };
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const sessionId = req.nextUrl.searchParams.get("sessionId");
  const sessionToken = req.nextUrl.searchParams.get("sessionToken");
  try {
    const admin = createAdminClient();
    const session = await loadSession(admin, sessionId, sessionToken);
    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404, headers: NO_STORE });
    }
    const messages = await loadMessages(admin, session.id);
    return NextResponse.json({ session: publicSession(session), messages }, { headers: NO_STORE });
  } catch (error) {
    console.error("[chat] GET failed", error);
    return NextResponse.json({ error: "Could not load chat" }, { status: 503, headers: NO_STORE });
  }
}

async function callXai(history: MessageRow[], user: { name: string | null; email: string | null } | null) {
  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) return null;
  const contextNote = user
    ? `The user is signed in to Galago${user.name ? ` as ${user.name}` : ""}.`
    : "The user is not signed in (or sign-in status is unknown).";
  const messages = [
    { role: "system", content: `${GIGI_SYSTEM_PROMPT}\n\n${contextNote}` },
    ...history
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role, content: m.content })),
  ];
  try {
    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: process.env.GIGI_MODEL || "grok-3-mini",
        temperature: 0.3,
        max_tokens: 450,
        messages,
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      console.error("[chat] xAI responded", res.status);
      return null;
    }
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = json.choices?.[0]?.message?.content;
    return typeof content === "string" && content.trim() ? content.trim() : null;
  } catch (error) {
    console.error("[chat] xAI call failed", error instanceof Error ? error.name : "unknown");
    return null;
  }
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message || message.length > MAX_MESSAGE) {
    return NextResponse.json(
      { error: `Please enter a message between 1 and ${MAX_MESSAGE} characters.` },
      { status: 400 }
    );
  }
  const pagePath =
    typeof body.pagePath === "string" && body.pagePath.startsWith("/") ? body.pagePath.slice(0, 200) : null;
  const wantsExisting = body.sessionId !== undefined && body.sessionId !== null;

  try {
    const admin = createAdminClient();
    const signedIn = await getSignedInUser();

    let session: SessionRow | null = null;
    let sessionToken: string;

    if (wantsExisting) {
      session = await loadSession(admin, body.sessionId, body.sessionToken);
      if (!session) {
        return NextResponse.json({ error: "Session not found", resetSession: true }, { status: 404 });
      }
      sessionToken = session.session_token;
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (pagePath) patch.page_path = pagePath;
      if (signedIn) {
        patch.user_id = signedIn.id;
        patch.user_email = signedIn.email;
        patch.user_name = signedIn.name;
      }
      const { data } = await admin.from("support_sessions").update(patch).eq("id", session.id).select(SESSION_COLS).single();
      if (data) session = data as SessionRow;
    } else {
      sessionToken = crypto.randomBytes(24).toString("hex");
      const { data, error } = await admin
        .from("support_sessions")
        .insert({
          session_token: sessionToken,
          user_id: signedIn?.id ?? null,
          user_email: signedIn?.email ?? null,
          user_name: signedIn?.name ?? null,
          page_path: pagePath,
        })
        .select(SESSION_COLS)
        .single();
      if (error || !data) {
        console.error("[chat] session insert failed", error?.message);
        return NextResponse.json({ error: "Could not start chat" }, { status: 503 });
      }
      session = data as SessionRow;
    }

    // Simple DB-backed rate limit per session.
    const since = new Date(Date.now() - RATE_LIMIT_WINDOW_MS).toISOString();
    const { count } = await admin
      .from("support_messages")
      .select("id", { count: "exact", head: true })
      .eq("session_id", session.id)
      .eq("role", "user")
      .gte("created_at", since);
    if ((count ?? 0) >= RATE_LIMIT_COUNT) {
      return NextResponse.json(
        { error: "You're sending messages very quickly. Please wait a few minutes and try again." },
        { status: 429 }
      );
    }

    const { error: insertError } = await admin.from("support_messages").insert({
      session_id: session.id,
      role: "user",
      sender: "user",
      content: message,
      metadata: pagePath ? { page_path: pagePath } : {},
    });
    if (insertError) {
      console.error("[chat] message insert failed", insertError.message);
      return NextResponse.json({ error: "Could not save message" }, { status: 503 });
    }

    const history = await loadMessages(admin, session.id, CONTEXT_MESSAGES);
    const base = {
      session_id: session.id,
      user_id: session.user_id,
      user_email: session.user_email,
      user_name: session.user_name,
      page_path: pagePath ?? session.page_path,
      user_message: message,
    };
    const recentForWebhook = history.map((m) => ({
      role: m.role,
      sender: m.sender,
      content: m.content,
      created_at: m.created_at,
    }));

    const markEscalated = async () => {
      await admin
        .from("support_sessions")
        .update({ status: "escalated", updated_at: new Date().toISOString() })
        .eq("id", session!.id);
    };

    const aiReply = await callXai(history, signedIn);

    if (aiReply) {
      const { reply, escalated: taggedByModel, reason } = extractEscalation(aiReply);
      const heuristic = shouldEscalateHeuristic(message);
      const escalated = taggedByModel || heuristic;
      const finalReply =
        reply || "I'm checking on that with our support team and will get back to you here shortly.";

      await admin.from("support_messages").insert({
        session_id: session.id,
        role: "assistant",
        sender: "gigi",
        content: finalReply,
        metadata: { escalated },
      });

      let pendingBotReply = false;
      if (escalated) {
        await markEscalated();
        const hook = await sendGigiWebhook({
          ...base,
          reason: reason ?? (heuristic ? "user_request" : "model_escalation"),
          recent_messages: recentForWebhook,
        });
        pendingBotReply = hook.ok;
      }

      const messages = await loadMessages(admin, session.id);
      return NextResponse.json(
        { sessionId: session.id, sessionToken, reply: finalReply, escalated, pendingBotReply, messages },
        { headers: NO_STORE }
      );
    }

    // No xAI key (or xAI failed): hand the conversation to the Grok Bot routine.
    await markEscalated();
    const hook = await sendGigiWebhook({
      ...base,
      reason: "direct_reply",
      recent_messages: recentForWebhook,
    });
    const messages = await loadMessages(admin, session.id);
    return NextResponse.json(
      {
        sessionId: session.id,
        sessionToken,
        reply: null,
        escalated: true,
        pendingBotReply: hook.ok,
        webhookFailed: !hook.ok,
        messages,
      },
      { headers: NO_STORE }
    );
  } catch (error) {
    console.error("[chat] POST failed", error);
    return NextResponse.json({ error: "Chat is temporarily unavailable. Please try again." }, { status: 503 });
  }
}
