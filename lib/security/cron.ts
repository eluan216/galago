import { isAdminSecret } from "@/lib/security/admin";
import { secretsMatch } from "@/lib/security/secrets";

/**
 * Vercel Cron sends Authorization: Bearer <CRON_SECRET> when that env var
 * is set on the project. Operators can also call the route with
 * x-galago-admin-secret. The x-vercel-cron header is not a credential.
 */
export function isCronAuthorized(headers: Headers): boolean {
  const cronSecret = process.env.CRON_SECRET;
  const auth = headers.get("authorization") || "";
  const bearer = auth.startsWith("Bearer ") ? auth.slice("Bearer ".length) : "";
  if (cronSecret && secretsMatch(bearer, cronSecret)) return true;
  if (isAdminSecret(headers.get("x-galago-admin-secret"))) return true;
  return false;
}
