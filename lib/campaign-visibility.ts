// Follower rule for who can see a campaign in the dashboard (migration 036).
// Off (null) = every clipper sees it. On = only clippers whose best verified
// account has at least that many followers see it, or can join it. Public
// pages ignore the rule on purpose: logged-out visitors see every campaign.

/** True when the campaign must not be shown to this clipper. Joined clippers
 *  always keep it, so raising the bar never hides work in progress. */
export function isHiddenFrom(
  minFollowers: number | null | undefined,
  bestFollowers: number,
  joined: boolean
): boolean {
  const min = minFollowers;
  if (!min || joined) return false;
  return bestFollowers < min;
}

/** Validates the brand's input: null turns the rule off, else a whole number above 0. */
export function cleanVisibilityMinFollowers(input: unknown): number | null {
  if (input === null) return null;
  if (typeof input !== "number" || !Number.isInteger(input) || input <= 0) {
    throw new Error("Enter a follower count above 0, or untick the follower rule.");
  }
  return input;
}

/** Highest follower count across the clipper's verified accounts (0 if none);
 *  null when the read failed (logged). Counts are only set when an account is verified. */
export async function readBestFollowers(
  db: { from: (table: string) => any },
  userId: string
): Promise<number | null> {
  const { data, error } = await db
    .from("social_accounts")
    .select("follower_count")
    .eq("user_id", userId)
    .eq("verified", true);
  if (error) {
    console.error("[visibility] follower count failed:", userId, error.message);
    return null;
  }
  return Math.max(0, ...((data ?? []) as { follower_count: number | null }[]).map((a) => Number(a.follower_count ?? 0)));
}

/** Same, with a failed read as 0, so gated campaigns stay hidden (fail closed). */
export async function bestVerifiedFollowers(db: { from: (table: string) => any }, userId: string): Promise<number> {
  return (await readBestFollowers(db, userId)) ?? 0;
}

/** Drops the campaigns this clipper may not see, for callers that only have
 *  campaign ids (service-role readers: overlay stats, Discord). */
export async function dropHidden<T extends { id: string; visibilityMinFollowers?: number | null }>(
  db: { from: (table: string) => any },
  userId: string,
  campaigns: T[]
): Promise<T[]> {
  if (!campaigns.some((c) => c.visibilityMinFollowers)) return campaigns;
  const [{ data: members }, best] = await Promise.all([
    db.from("campaign_members").select("campaign_id").eq("user_id", userId),
    bestVerifiedFollowers(db, userId),
  ]);
  const joined = new Set(((members ?? []) as { campaign_id: string }[]).map((m) => m.campaign_id));
  return campaigns.filter((c) => !isHiddenFrom(c.visibilityMinFollowers, best, joined.has(c.id)));
}
