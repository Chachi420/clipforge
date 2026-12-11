/**
 * One social account, one Wondeed owner. Used by the bio-code bot
 * (lib/actions.ts) and by both admin approve paths, so no path can verify a
 * handle another user already has verified. Migration 034's unique index
 * enforces the same rule in the database; isUniqueViolation() turns its
 * error into the same message when two verifications race.
 */
import { ilikeExact } from "./handle";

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
