"use server";


import { attempt } from "./action-result";
import { tracked } from "./flow-log";
import { requireBrand } from "./brand-actions";
import { createClient } from "./supabase/server";
import { createServiceClient } from "./supabase/service";
import { revalidatePath } from "next/cache";
import type { CampaignInvite, RateTier } from "./types";
import { checkEligibility } from "./campaign-eligibility";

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

/**
 * Add the signed-in clipper to a campaign. Enforces eligibility — throws a
 * human-readable error when the clipper doesn't qualify. Safe to call
 * repeatedly (upsert). Doesn't revalidate: the two actions below decide.
 */
async function addMember(campaignId: string): Promise<void> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Please sign in to join this campaign.");

  const check = await checkEligibility(supabase, campaignId, user.id);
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
 * Not exported: every export here is a public endpoint, and the userId comes
 * from the caller. Currently unused.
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
