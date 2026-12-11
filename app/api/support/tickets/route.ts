import { NextResponse, type NextRequest } from "next/server";
import { parseSupportTicket } from "@/lib/support-ticket";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { apiError, logServerError } from "@/lib/security/http";
import { clientKey, rateLimitDurable } from "@/lib/security/rate-limit";

export const runtime = "nodejs";

const WINDOW_MS = 60 * 60 * 1000;
const LIMIT = 5;

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "Invalid request");
  }

  const parsed = parseSupportTicket(body);
  if (!parsed.success) {
    return apiError(400, parsed.error.issues[0]?.message || "Check the form and try again.");
  }

  if (parsed.data.website && parsed.data.website.trim()) {
    return NextResponse.json({ ok: true });
  }

  const email = parsed.data.email.toLowerCase();
  const ipLimit = await rateLimitDurable(
    `support:ip:${clientKey(request)}`,
    LIMIT,
    WINDOW_MS
  );
  if (!ipLimit.ok) {
    return apiError(429, "Too many messages. Email support@galagong.com or try again later.");
  }
  const emailLimit = await rateLimitDurable(
    `support:email:${email}`,
    LIMIT,
    WINDOW_MS
  );
  if (!emailLimit.ok) {
    return apiError(429, "Too many messages from this email. Try again later.");
  }

  let userId: string | null = null;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    userId = user?.id ?? null;
  } catch {
    userId = null;
  }

  try {
    const admin = createAdminClient();
    const { error } = await admin.from("support_tickets").insert({
      user_id: userId,
      name: parsed.data.name,
      email,
      subject: parsed.data.subject,
      message: parsed.data.message,
      source: "contact",
    });
    if (error) {
      logServerError("support_ticket_insert", error);
      return apiError(
        503,
        "We could not save your message. Email support@galagong.com and include your transaction reference."
      );
    }
  } catch (error) {
    logServerError("support_ticket_insert", error);
    return apiError(
      503,
      "We could not save your message. Email support@galagong.com and include your transaction reference."
    );
  }

  return NextResponse.json({ ok: true });
}
