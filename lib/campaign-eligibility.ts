/**
 * Who may join a campaign. A plain server module on purpose: the functions
 * take the user id from their caller, so they must not be exported from a
 * "use server" file, where every export is a public endpoint.
 */
import { isHiddenFrom, readBestFollowers } from "./campaign-visibility";
import type { EligibilityType } from "./types";

type Db = { from: (table: string) => any };

function unreadable(what: string, error: { message: string }): never {
  console.error(`[eligibility] ${what} read failed:`, error.message);
  throw new Error("We couldn't check this campaign right now. Please try again.");
}

/** Result of an eligibility check for joining a campaign. */
export interface EligibilityCheck {
  eligible: boolean;
  /** Human-readable reason when not eligible. */
  reason?: string;
  /** Quantified gap, for "what's missing" UI. */
  missing?: { need: number; have: number; metric: string };
}

/**
 * Whether a clipper meets a campaign's join requirements. Throws when
 * something it depends on couldn't be read, so a failed lookup never reads as
 * "you don't qualify".
 */
export async function checkEligibility(
  db: Db,
  campaignId: string,
  userId: string
): Promise<EligibilityCheck> {
  const { data: campaign, error } = await db
    .from("campaigns")
    // "*" rather than a column list: visibility_min_followers (036) may not exist yet.
    .select("*")
    .eq("id", campaignId)
    .single();
  // PGRST116 = no such row.
  if (error && error.code !== "PGRST116") return unreadable("campaign", error);
  if (!campaign) return { eligible: false, reason: "Campaign not found." };
  // Every join path (dashboard, overlay, Discord /join) goes through here.
  if (Number((campaign as any).days_left ?? 0) <= 0) {
    return { eligible: false, reason: "This campaign has ended." };
  }
  if ((campaign as any).status !== "active" && (campaign as any).status !== "private") {
    return { eligible: false, reason: "This campaign isn't accepting new clippers right now." };
  }

  // Private campaigns are invite-only whatever their eligibility type says.
  const type = ((campaign as any).status === "private"
    ? "invite_only"
    : ((campaign as any).eligibility_type ?? "open")) as EligibilityType;

  // Verified accounts are the source of truth for follower counts. Read once,
  // only when the follower rule or a followers-type check needs it.
  const visibilityMin = ((campaign as any).visibility_min_followers ?? null) as number | null;
  const bestFollowers =
    visibilityMin || type === "followers" ? await readBestFollowers(db, userId) : 0;
  if (bestFollowers === null) return unreadable("followers", { message: "see [visibility] above" });

  // A campaign hidden from this clipper by the follower rule can't be joined by link either.
  if (visibilityMin && isHiddenFrom(visibilityMin, bestFollowers, false)) {
    return {
      eligible: false,
      reason: `This campaign is only open to clippers with ${visibilityMin.toLocaleString()}+ followers on a verified account.`,
    };
  }

  if (type === "open") return { eligible: true };

  if (type === "invite_only") {
    const { data: invite, error: inviteError } = await db
      .from("campaign_invites")
      .select("id")
      .eq("campaign_id", campaignId)
      .eq("clipper_id", userId)
      .in("status", ["pending", "accepted"])
      .maybeSingle();
    if (inviteError) return unreadable("invite", inviteError);
    if (invite) return { eligible: true };
    return { eligible: false, reason: "This campaign is invite-only. Ask the brand for an invite." };
  }

  if (type === "followers") {
    const need = Number((campaign as any).min_followers ?? 0);
    if (bestFollowers >= need) return { eligible: true };
    return {
      eligible: false,
      reason: `This campaign requires ${need.toLocaleString()}+ followers on a verified account.`,
      missing: { need, have: bestFollowers, metric: "followers" },
    };
  }

  if (type === "engagement") {
    const need = Number((campaign as any).min_avg_views ?? 0);
    // Average of latest view snapshots across the clipper's approved clips.
    // Only approved ones: anyone can submit someone else's viral post.
    const { data: clips, error: clipsError } = await db
      .from("clips")
      .select("id")
      .eq("user_id", userId)
      .eq("tracking_status", "tracking");
    if (clipsError) return unreadable("clips", clipsError);
    const clipIds = (clips ?? []).map((c: any) => c.id);
    let avgViews = 0;
    if (clipIds.length > 0) {
      const { data: snaps, error: snapsError } = await db
        .from("clip_metric_snapshots")
        .select("clip_id, views, scanned_at")
        .in("clip_id", clipIds)
        .order("scanned_at", { ascending: false });
      if (snapsError) return unreadable("views", snapsError);
      const latest: Record<string, number> = {};
      for (const s of (snaps ?? []) as any[]) {
        if (latest[s.clip_id] == null) latest[s.clip_id] = Number(s.views ?? 0);
      }
      const vals = Object.values(latest);
      avgViews = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 0;
    }
    if (avgViews >= need) return { eligible: true };
    return {
      eligible: false,
      reason: `This campaign requires ${need.toLocaleString()}+ average views per clip.`,
      missing: { need, have: avgViews, metric: "avg views" },
    };
  }

  return { eligible: true };
}
