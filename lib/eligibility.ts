"use server";


import { attempt } from "./action-result";
import { tracked } from "./flow-log";
import { requireBrand } from "./brand-actions";
import { createClient } from "./supabase/server";
import { createServiceClient } from "./supabase/service";
import { revalidatePath } from "next/cache";
import type { CampaignInvite, RateTier, EligibilityType } from "./types";
import { bestVerifiedFollowers, isHiddenFrom } from "./campaign-visibility";

/** Rate tiers for a brand-owned campaign. Exported so the edit form can preload them. */
export async function getCampaignRateTiers(campaignId: string): Promise<RateTier[]> {
  const { supabase, brandId } = await requireBrand();
  const { data: campaign } = await supabase
    .from("campaigns")
    .select("id")
    .eq("id", campaignId)
    .eq("brand_id", brandId)
    .single();
  if (!campaign) return [];
  const { data, error } = await supabase
    .from("campaign_rate_tiers")
    .select("id, min_followers, multiplier")
    .eq("campaign_id", campaignId)
    .order("min_followers", { ascending: true });
  if (error) return [];
  return (data ?? []).map((r: any) => ({
    id: r.id,
    minFollowers: r.min_followers,
    multiplier: Number(r.multiplier),
  }));
}

/**
 * Invite a clipper to an invite-only campaign.
 * Backend agent: flesh out with email lookup, code generation, etc.
 * UI contract: inviteClipper(campaignId, clipperId) — clipperId may be a
 * user id, username, or email; implementations should resolve it.
 */
async function inviteClipper__impl(
  campaignId: string,
  clipperId: string
): Promise<{ ok: boolean; message: string }> {
  const { supabase, brandId } = await requireBrand();
  const id = clipperId.trim();
  if (!id) throw new Error("Enter a clipper username or email.");

  // Verify the campaign belongs to this brand and is invite-only.
  const { data: campaign, error: campError } = await supabase
    .from("campaigns")
    .select("id, eligibility_type")
    .eq("id", campaignId)
    .eq("brand_id", brandId)
    .single();
  if (campError || !campaign) throw new Error("Campaign not found.");
  if ((campaign as any).eligibility_type !== "invite_only") {
    throw new Error("This campaign is not invite-only.");
  }

  // Resolve the clipper by email or display name.
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, display_name, email")
    .or(`email.eq.${id},display_name.eq.${id}`)
    .maybeSingle();

  const code = Math.random().toString(36).slice(2, 10).toUpperCase();
  const { error } = await supabase.from("campaign_invites").insert({
    campaign_id: campaignId,
    clipper_id: (profile as any)?.id ?? null,
    email: (profile as any)?.email ?? (id.includes("@") ? id : null),
    code,
    status: "pending",
  });
  if (error) throw new Error(error.message);

  revalidatePath("/brand", "layout");
  return {
    ok: true,
    message: (profile as any)
      ? `Invite sent to ${(profile as any).display_name}.`
      : `Invite code ${code} created.`,
  };
}

/** List invites for a brand-owned campaign. */export async function getCampaignInvites(campaignId: string): Promise<CampaignInvite[]> {
  const { supabase, brandId } = await requireBrand();
  const { data: campaign } = await supabase
    .from("campaigns")
    .select("id")
    .eq("id", campaignId)
    .eq("brand_id", brandId)
    .single();
  if (!campaign) throw new Error("Campaign not found.");

  const { data, error } = await supabase
    .from("campaign_invites")
    .select("id, campaign_id, clipper_id, email, code, status, created_at")
    .eq("campaign_id", campaignId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({
    id: r.id,
    campaignId: r.campaign_id,
    clipperId: r.clipper_id,
    email: r.email,
    code: r.code,
    status: r.status,
    createdAt: r.created_at,
  }));
}

/** Revoke a pending invite. */
async function revokeInvite__impl(inviteId: string): Promise<void> {
  const { supabase, brandId } = await requireBrand();
  // Ensure the invite belongs to a campaign owned by this brand.
  const { data: invite } = await supabase
    .from("campaign_invites")
    .select("id, campaign_id, campaigns!inner(brand_id)")
    .eq("id", inviteId)
    .single();
  if (!invite || (invite as any).campaigns?.brand_id !== brandId) {
    throw new Error("Invite not found.");
  }
  const { error } = await supabase
    .from("campaign_invites")
    .update({ status: "expired" })
    .eq("id", inviteId);
  if (error) throw new Error(error.message);
  revalidatePath("/brand", "layout");
}

/* ------------------------------------------------------------------ */
/* Clipper-side eligibility: check + join                               */
/* ------------------------------------------------------------------ */

/** Result of an eligibility check for joining a campaign. */
export interface EligibilityCheck {
  eligible: boolean;
  /** Human-readable reason when not eligible. */
  reason?: string;
  /** Quantified gap, for "what's missing" UI. */
  missing?: { need: number; have: number; metric: string };
}

/**
 * Check whether a clipper meets a campaign's join requirements.
 *
 * Deliberately NOT exported: every export of a "use server" file is a
 * public endpoint, and this takes the userId from the caller — anyone could
 * probe any user's eligibility. Internal callers pass the session user.
 * For server-component gating, move it to a non-"use server" module.
 */
async function checkEligibility(
  campaignId: string,
  userId: string
): Promise<EligibilityCheck> {
  const supabase = createClient();

  const { data: campaign } = await supabase
    .from("campaigns")
    // "*" rather than a column list: visibility_min_followers (036) may not exist yet.
    .select("*")
    .eq("id", campaignId)
    .single();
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
    visibilityMin || type === "followers" ? await bestVerifiedFollowers(supabase, userId) : 0;

  // A campaign hidden from this clipper by the follower rule can't be joined by link either.
  if (visibilityMin && isHiddenFrom(visibilityMin, bestFollowers, false)) {
    return {
      eligible: false,
      reason: `This campaign is only open to clippers with ${visibilityMin.toLocaleString()}+ followers on a verified account.`,
    };
  }

  if (type === "open") return { eligible: true };

  if (type === "invite_only") {
    const { data: invite } = await supabase
      .from("campaign_invites")
      .select("id")
      .eq("campaign_id", campaignId)
      .eq("clipper_id", userId)
      .in("status", ["pending", "accepted"])
      .maybeSingle();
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
    const { data: clips } = await supabase
      .from("clips")
      .select("id")
      .eq("user_id", userId)
      .eq("tracking_status", "tracking");
    const clipIds = (clips ?? []).map((c: any) => c.id);
    let avgViews = 0;
    if (clipIds.length > 0) {
      const { data: snaps } = await supabase
        .from("clip_metric_snapshots")
        .select("clip_id, views, scanned_at")
        .in("clip_id", clipIds)
        .order("scanned_at", { ascending: false });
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

/**
 * Add the signed-in clipper to a campaign. Enforces eligibility — throws a
 * human-readable error when the clipper doesn't qualify. Safe to call
 * repeatedly (upsert). Doesn't revalidate: the two actions below decide.
 */
async function addMember(campaignId: string): Promise<void> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Please sign in to join this campaign.");

  const check = await checkEligibility(campaignId, user.id);
  if (!check.eligible) {
    throw new Error(check.reason ?? "You don't meet this campaign's requirements.");
  }

  // Memberships and invite acceptance are service-role writes (migration 021):
  // clippers can't insert campaign_members themselves, so the eligibility
  // check above is the only way in.
  const svc = createServiceClient();
  if (!svc) throw new Error("Joining is temporarily unavailable. Please try again shortly.");

  const { error } = await svc
    .from("campaign_members")
    .upsert({ user_id: user.id, campaign_id: campaignId }, { onConflict: "user_id,campaign_id" });
  if (error) throw new Error(error.message);

  // Consume a pending invite if this was an invite-only join.
  await svc
    .from("campaign_invites")
    .update({ status: "accepted" })
    .eq("campaign_id", campaignId)
    .eq("clipper_id", user.id)
    .eq("status", "pending");
}

/** Join and re-render the dashboard in the same response (campaign page, Discord bot). */
async function joinCampaign__impl(campaignId: string): Promise<void> {
  await addMember(campaignId);
  revalidatePath("/dashboard", "layout");
}

/**
 * Effective rate multiplier for a clipper on a campaign, based on their
 * best verified follower count vs the brand's rate tiers.
 * Returns 1.0 when no tiers are configured.
 *
 * Not exported for the same reason as checkEligibility (caller-supplied
 * userId on a public server action). Currently unused.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function getRateMultiplier(
  campaignId: string,
  userId: string
): Promise<number> {
  const supabase = createClient();
  const { data: tiers } = await supabase
    .from("campaign_rate_tiers")
    .select("min_followers, multiplier")
    .eq("campaign_id", campaignId)
    .order("min_followers", { ascending: false });
  if (!tiers || tiers.length === 0) return 1.0;

  const { data: accounts } = await supabase
    .from("social_accounts")
    .select("follower_count")
    .eq("user_id", userId)
    .eq("verified", true);
  const best = Math.max(
    0,
    ...((accounts ?? []).map((a: any) => Number(a.follower_count ?? 0)))
  );
  if (best === 0) return 1.0;

  for (const t of tiers) {
    if (best >= Number((t as any).min_followers)) return Number((t as any).multiplier);
  }
  return 1.0;
}



/* ------------------------------------------------------------------ */

// ── Client-facing wrappers ──────────────────────────────────
// Failures come back as data (see lib/action-result.ts) so the real
// message survives production builds. Callers: `await call(action(...))`.

export async function inviteClipper(...args: Parameters<typeof inviteClipper__impl>) {
  return attempt(() => inviteClipper__impl(...args));
}

export async function revokeInvite(...args: Parameters<typeof revokeInvite__impl>) {
  return attempt(() => revokeInvite__impl(...args));
}

export async function joinCampaign(...args: Parameters<typeof joinCampaign__impl>) {
  return tracked("join", () => attempt(() => joinCampaign__impl(...args)));
}

/**
 * Join without re-rendering anything in the response, so the campaign overlay
 * can confirm straight away. Nothing is revalidated: CampaignGrid marks the
 * campaign joined locally (see the note there on cached dashboard pages).
 */
export async function joinCampaignInPlace(...args: Parameters<typeof addMember>) {
  return tracked("join", () => attempt(() => addMember(...args)));
}
