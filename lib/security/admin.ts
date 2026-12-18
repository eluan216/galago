/**
 * Admin authorization for sensitive ops routes.
 * - Header: x-galago-admin-secret === ADMIN_API_SECRET, or
 * - User id listed in ADMIN_USER_IDS (bootstrap super-admin), or
 * - public.profiles.role === 'admin' (checked server-side)
 *
 * Dashboard access fails closed when neither the bootstrap list nor the
 * profile role grants admin.
 */

import { secretsMatch } from "@/lib/security/secrets";

export const BOOTSTRAP_ADMIN_USER_ID = "fa41432f-e7c1-4e61-8766-402efefae23d";

export const PROFILE_ROLES = ["user", "reseller", "admin", "merchant"] as const;
export type ProfileRole = (typeof PROFILE_ROLES)[number];

export const ASSIGNABLE_ADMIN_ROLES = ["user", "admin"] as const;
export type AssignableAdminRole = (typeof ASSIGNABLE_ADMIN_ROLES)[number];

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function adminUserIds(): string[] {
  return (process.env.ADMIN_USER_IDS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isAdminSecret(header: string | null): boolean {
  return secretsMatch(header, process.env.ADMIN_API_SECRET);
}

export function isAdminUserId(userId: string | null | undefined): boolean {
  if (!userId) return false;
  return adminUserIds().includes(userId);
}

export function isProfileRole(value: unknown): value is ProfileRole {
  return (
    typeof value === "string" &&
    (PROFILE_ROLES as readonly string[]).includes(value)
  );
}

export function isAssignableAdminRole(
  value: unknown
): value is AssignableAdminRole {
  return value === "user" || value === "admin";
}

export function isUserUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

/** Sync check used by ops routes: secret or bootstrap ADMIN_USER_IDS. */
export function requireAdmin(opts: {
  userId?: string | null;
  adminSecretHeader?: string | null;
}): boolean {
  return (
    isAdminSecret(opts.adminSecretHeader ?? null) ||
    isAdminUserId(opts.userId)
  );
}

export type ProfileRoleLookup = (
  userId: string
) => Promise<string | null | undefined>;

/**
 * Signed-in admin if the user is in ADMIN_USER_IDS or profiles.role is admin.
 * A missing user, empty bootstrap list with a non-admin role, or a failed
 * profile lookup all deny access.
 */
export async function isAuthorizedAdminUser(
  userId: string | null | undefined,
  lookupRole: ProfileRoleLookup
): Promise<boolean> {
  if (!userId) return false;
  if (isAdminUserId(userId)) return true;
  try {
    const role = await lookupRole(userId);
    return role === "admin";
  } catch {
    return false;
  }
}

export type RoleChangeInput = {
  actorUserId: string;
  targetUserId: unknown;
  nextRole: unknown;
  currentRole: unknown;
};

export type RoleChangeDecision =
  | { ok: true; targetUserId: string; nextRole: AssignableAdminRole }
  | { ok: false; status: 400 | 403 | 404; error: string };

/** Pure guards for promote/demote. Call after the actor is already an admin. */
export function evaluateRoleChange(input: RoleChangeInput): RoleChangeDecision {
  if (!isUserUuid(input.targetUserId)) {
    return { ok: false, status: 400, error: "Choose a valid user." };
  }
  if (!isAssignableAdminRole(input.nextRole)) {
    return { ok: false, status: 400, error: "Role must be user or admin." };
  }
  if (input.currentRole == null) {
    return { ok: false, status: 404, error: "User not found." };
  }
  if (!isProfileRole(input.currentRole)) {
    return { ok: false, status: 400, error: "That account has an unknown role." };
  }

  if (input.nextRole === "user") {
    if (input.targetUserId === input.actorUserId) {
      return { ok: false, status: 403, error: "You cannot demote yourself." };
    }
    if (isAdminUserId(input.targetUserId)) {
      return {
        ok: false,
        status: 403,
        error: "Bootstrap admin accounts cannot be demoted.",
      };
    }
    if (input.currentRole !== "admin") {
      return {
        ok: false,
        status: 400,
        error: "Only an admin account can be demoted to user.",
      };
    }
  }

  if (input.nextRole === "admin" && input.currentRole === "admin") {
    return { ok: true, targetUserId: input.targetUserId, nextRole: "admin" };
  }

  return {
    ok: true,
    targetUserId: input.targetUserId,
    nextRole: input.nextRole,
  };
}
