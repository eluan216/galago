/** Client helper: verify the Turnstile token on the server before auth. */

export type BotCheckResult = { ok: true } | { ok: false; error: string };

export async function verifyBotCheck(
  token: string,
  email: string
): Promise<BotCheckResult> {
  try {
    const res = await fetch("/api/auth/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token, email }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
    };
    if (res.ok && data.ok) return { ok: true };
    return {
      ok: false,
      error:
        typeof data.error === "string"
          ? data.error
          : "Bot check failed. Try again.",
    };
  } catch {
    return {
      ok: false,
      error: "Could not reach the server. Check your connection and try again.",
    };
  }
}
