import { timingSafeEqual } from "crypto";

/** Constant-time comparison for secrets and webhook signatures. */
export function secretsMatch(
  supplied: string | null | undefined,
  expected: string | null | undefined
): boolean {
  if (!supplied || !expected) return false;
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
