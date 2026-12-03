/**
 * Admin authorization for sensitive ops routes.
 * - Header: x-galago-admin-secret === ADMIN_API_SECRET, or
 * - User id listed in ADMIN_USER_IDS (comma-separated UUIDs)
 */

import { timingSafeEqual } from "crypto";

export function isAdminSecret(header: string | null): boolean {
  const expected = process.env.ADMIN_API_SECRET;
  if (!expected || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function isAdminUserId(userId: string | null | undefined): boolean {
  if (!userId) return false;
  const raw = process.env.ADMIN_USER_IDS || "";
  const ids = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return ids.includes(userId);
}

export function requireAdmin(opts: {
  userId?: string | null;
  adminSecretHeader?: string | null;
}): boolean {
  return (
    isAdminSecret(opts.adminSecretHeader ?? null) ||
    isAdminUserId(opts.userId)
  );
}
