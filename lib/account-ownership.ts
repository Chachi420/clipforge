/**
 * One social account, one Wondeed owner. Used by the bio-code bot
 * (lib/actions.ts) and by both admin approve paths, so no path can verify a
 * handle another user already has verified. Migration 034's unique index
 * enforces the same rule in the database; isUniqueViolation() turns its
 * error into the same message when two verifications race.
 */
import { ilikeExact } from "./handle.ts";

type Db = { from: (table: string) => any };

export const alreadyOwnedMessage = (handle: string) =>
  `${handle} is already verified by another Wondeed account. If it's yours, contact support.`;

/** Postgres unique_violation, as supabase-js reports it. */
export const isUniqueViolation = (error: { code?: string } | null | undefined) => error?.code === "23505";

/** True when a user other than `userId` has this handle verified on this platform. */
export async function verifiedByAnotherUser(db: Db, platform: string, handle: string, userId: string): Promise<boolean> {
  const { data, error } = await db
    .from("social_accounts")
    .select("id")
    .eq("platform", platform)
    .ilike("handle", ilikeExact(handle))
    .eq("verified", true)
    .neq("user_id", userId)
    .limit(1);
  if (error) throw new Error("Verification is temporarily unavailable. Please try again shortly.");
  return (data ?? []).length > 0;
}

/**
 * Is the verification code in this bio? Used by every automated bio check.
 * Forgiving about how it was typed on a phone: casing, spaces, and dashes
 * (iOS turns "-" into "–"/"—") are ignored, as are full-width letters.
 * Codes are CF + 6 random characters, so a chance match stays ~1 in 900M.
 */
export function codeInBio(bio: string, code: string): boolean {
  if (!isIssuedCode(code)) return false;
  return squash(bio).includes(squash(code));
}

const squash = (s: string) => s.normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Codes are "CF-" + 6 letters/digits (lib/actions.ts, migration 002; the
 *  database enforces the same shape since 047). Only these are accepted. */
export const ISSUED_CODE = /^CF-?[A-Z0-9]{6}$/;
export function isIssuedCode(code: string | null | undefined): code is string {
  return typeof code === "string" && ISSUED_CODE.test(code);
}
