import { isAdminSecret } from "@/lib/security/admin";

/**
 * Vercel Cron sends Authorization: Bearer <CRON_SECRET> when that env var
 * is set on the project. Operators can also call the route with
 * x-galago-admin-secret.
 */
export function isCronAuthorized(headers: Headers): boolean {
  const cronSecret = process.env.CRON_SECRET;
  const auth = headers.get("authorization");
  if (cronSecret && auth === `Bearer ${cronSecret}`) return true;
  if (isAdminSecret(headers.get("x-galago-admin-secret"))) return true;
  if (cronSecret && headers.get("x-vercel-cron") === "1") return true;
  return false;
}
