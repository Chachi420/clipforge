"use server";


import { cache } from "react";
import { attempt } from "./action-result";
import { getSessionUser } from "./auth";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { getBrand, getUserRole } from "./brand-db";
import { isAdminUser, ADMIN_EMAIL } from "./admin";
import { cleanOptionalUrl } from "./safe-url";
import { adminDb } from "./admin-db";
import { insertNotificationInternal } from "./admin-internal";
import { CONNECTABLE_PLATFORMS, type Platform, type PayoutMethod, type EligibilityType, type RateTier, type ResourceLink } from "./types";
import { cleanResourceLinks } from "./resource-links";
import { cleanPayoutMethods, payoutMethodColumns } from "./campaign-payout-methods";
import { cleanVisibilityMinFollowers } from "./campaign-visibility";
import { brandSpend, campaignSpend } from "./brand-spend";
import { enforceLimits } from "./campaign-limits";
import { wantsBudgetProgress } from "./budget-progress";
import { cleanViewCap, DEFAULT_MAX_PAID_VIEWS } from "./view-cap";
import { cleanRateTiers } from "./rate-tiers";

/** A campaign can only ask for platforms clippers can post from. */
function checkPlatforms(platforms: Platform[]): Platform[] {
  if (platforms.length === 0) throw new Error("Pick at least one platform.");
  if (platforms.some((p) => !CONNECTABLE_PLATFORMS.includes(p))) {
    throw new Error("Pick from YouTube, Instagram or TikTok.");
  }
  return platforms;
}

/**
 * Throws/redirects unless the caller is a signed-in user with
 * profiles.role='brand' AND a brands row. Auto-creates the brands row on
 * first access so a newly-provisioned brand account just works.
 * Every brand server action MUST go through this — never trust client input.
 */
export async function requireBrand() {
  return brandContext();
}

/** Cached per page render: the brand layout and the page both ask. Server
 *  actions run outside a render, so they always check afresh. */
const brandContext = cache(async () => {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new Error("Demo mode: connect Supabase to enable brand actions.");
  }
  const supabase = createClient();
  const user = await getSessionUser();
  if (!user) redirect("/brand/login");

  const role = await getUserRole(user.id);
  // The owner (admin email) can always open the brand side — for QA, support,
  // and demos.
  // Auto-provision: anyone signing in via the brand flow gets brand access
  // immediately (role transitions to brand; one role per account, never dual).
  if (role !== "brand" && !isAdminUser(user)) {
    const { error: roleError } = await supabase
      .from("profiles")
      .update({ role: "brand" })
      .eq("id", user.id);
    if (roleError) throw new Error(roleError.message);
  }

  let brand = await getBrand(user.id);
  if (!brand) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("display_name, email")
      .eq("id", user.id)
      .single();
    const name =
      (profile as any)?.display_name || (user.email ?? "Brand").split("@")[0];
    // Upsert (not insert) — layout and page may race to create the brand.
    const { data, error } = await supabase
      .from("brands")
      .upsert(
        {
          owner_id: user.id,
          name,
          contact_email: user.email ?? (profile as any)?.email ?? "",
        },
        { onConflict: "owner_id" }
      )
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    brand = {
      id: data.id,
      ownerId: data.owner_id,
      name: data.name,
      logoUrl: data.logo_url ?? "",
      contactEmail: data.contact_email ?? "",
      createdAt: (data.created_at ?? "").slice(0, 10),
    };
  }
  return { supabase, userId: user.id, brandId: brand.id, brand };
});

/** Verify a campaign belongs to the caller's brand; returns its id. */
async function ownCampaign(supabase: any, brandId: string, campaignId: string) {
  const { data, error } = await supabase
    .from("campaigns")
    .select("id")
    .eq("id", campaignId)
    .eq("brand_id", brandId)
    .single();
  if (error || !data) throw new Error("Campaign not found.");
  return data.id as string;
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "campaign"
  );
}

export interface CampaignBriefInput {
  name: string;
  coverUrl?: string | null;
  category: string;
  type: "per_view" | "bounty";
  platforms: Platform[];
  ratePer100k: number;
  platformRates?: Partial<Record<Platform, number>>;
  budgetCap?: number | null;
  /** Show clippers how much of the budget has been earned. */
  showBudgetProgress?: boolean;
  durationMode: "deadline" | "budget";
  daysLeft: number;
  minViewsPerPost: number;
  minViewsTotal: number;
  /** Most views one post is paid for, as typed ("1M", "200K") or a number; blank = 2M. */
  maxPaidViews?: string | number | null;
  payoutMethods: PayoutMethod[];
  rules: string;
  bountyPot?: number | null;
  eligibilityType?: EligibilityType;
  minFollowers?: number | null;
  minAvgViews?: number | null;
  /** Only clippers with this many verified followers see the campaign; null = everyone. */
  visibilityMinFollowers?: number | null;
  rateTiers?: RateTier[];
  promoFormats?: string[];
  aspectRatios?: string[];
  minDurationSec?: number | null;
  maxDurationSec?: number | null;
  requiredHashtags?: string[];
  requiredTags?: string[];
  sourceMaterialUrl?: string | null;
  resourceLinks?: ResourceLink[];
  minClipsExpected?: number;
  requiresPreapproval?: boolean;
}

/** Turn "column resource_links does not exist" into something actionable. */
function resourceLinksError(message: string): string {
  return /resource_links/.test(message)
    ? "Resource links aren't enabled on the database yet (run supabase/migrations/026_campaign_resource_links.sql). Remove the links to save for now."
    : message;
}

/** Settings save errors in plain words. The database (migration 021) only
 *  lets a live campaign lower its view minimums. */
function settingsSaveError(message: string): string {
  return /view minimums can only be lowered/.test(message)
    ? "This campaign is live, so view minimums can only be lowered, not raised. Nothing was saved."
    : /campaigns_max_paid_views_min/.test(message)
      ? "Max paid views must be at least 1,000. Nothing was saved."
      : resourceLinksError(message);
}

/** Sales-led brief: creates the campaign as status='pending' for admin review. */
async function createCampaignBrief__impl(input: CampaignBriefInput) {
  const { supabase, brandId } = await requireBrand();
  const name = input.name.trim();
  if (name.length < 3) throw new Error("Give the campaign a name (3+ characters).");
  if (!(input.ratePer100k > 0)) throw new Error("Set a rate per 100k views.");
  checkPlatforms(input.platforms);

  // Validate before any DB work; the key is only sent when set, so a live DB
  // that hasn't run migration 025 still accepts briefs without a cover.
  const coverUrl = cleanOptionalUrl(input.coverUrl, "Cover image link");
  const resourceLinks = cleanResourceLinks(input.resourceLinks);
  const payoutMethods = cleanPayoutMethods(input.payoutMethods);
  // Checked before the campaign row exists, so a bad tier leaves nothing behind.
  const tiers = cleanRateTiers(input.rateTiers ?? []);

  const base = slugify(name);
  let slug = base;
  for (let i = 2; i < 100; i++) {
    const { data } = await supabase.from("campaigns").select("id").eq("slug", slug).maybeSingle();
    if (!data) break;
    slug = `${base}-${i}`;
  }

  const { data, error } = await supabase
    .from("campaigns")
    .insert({
      slug,
      name,
      brand_id: brandId,
      status: "pending",
      type: input.type,
      category: input.category || "Other",
      platforms: input.platforms,
      ...payoutMethodColumns(payoutMethods),
      rate_per_100k: input.ratePer100k,
      platform_rates: input.platformRates ?? null,
      budget_cap: input.budgetCap ?? null,
      // Only sent when on, so other briefs never touch the column.
      ...(wantsBudgetProgress(input.showBudgetProgress, input.budgetCap) ? { show_budget_progress: true } : {}),
      duration_mode: input.durationMode,
      payout_mode: "payrate",
      days_left: Math.max(1, Math.min(365, Math.floor(input.daysLeft) || 30)),
      min_views_per_post: Math.max(0, Math.floor(input.minViewsPerPost) || 0),
      min_views_total: Math.max(0, Math.floor(input.minViewsTotal) || 0),
      max_paid_views_per_clip: cleanViewCap(
        input.maxPaidViews == null || input.maxPaidViews === "" ? DEFAULT_MAX_PAID_VIEWS : input.maxPaidViews,
        Math.max(0, Math.floor(input.minViewsPerPost) || 0)
      ),
      bounty_pot: input.bountyPot ?? null,
      rules: input.rules ?? "",
      eligibility_type: input.eligibilityType ?? "open",
      min_followers: input.minFollowers ?? null,
      min_avg_views: input.minAvgViews ?? null,
      // Only sent when the rule is on, so campaigns without it never touch the column.
      ...(input.visibilityMinFollowers != null
        ? { visibility_min_followers: cleanVisibilityMinFollowers(input.visibilityMinFollowers) }
        : {}),
      promo_formats: input.promoFormats ?? ["video"],
      aspect_ratios: input.aspectRatios ?? ["9:16"],
      min_duration_sec: input.minDurationSec ?? null,
      max_duration_sec: input.maxDurationSec ?? null,
      required_hashtags: input.requiredHashtags ?? [],
      required_tags: input.requiredTags ?? [],
      source_material_url: cleanOptionalUrl(input.sourceMaterialUrl, "Source material link"),
      min_clips_expected: Math.max(1, Math.floor(input.minClipsExpected ?? 1)),
      requires_preapproval: input.requiresPreapproval ?? false,
      ...(coverUrl ? { cover_url: coverUrl } : {}),
      // Only sent when used, so briefs still submit on a database that has
      // not run migration 026 yet.
      ...(resourceLinks.length > 0 ? { resource_links: resourceLinks } : {}),
    })
    .select("id, slug")
    .single();
  if (error) throw new Error(resourceLinksError(error.message));

  // Save rate tiers (optional).
  const campaignId = (data as any).id as string;
  if (tiers.length > 0) {
    const { error: tierError } = await supabase.from("campaign_rate_tiers").insert(
      tiers.map((t) => ({ campaign_id: campaignId, ...t }))
    );
    if (tierError) throw new Error(tierError.message);
  }

  revalidatePath("/brand/campaigns");
  revalidatePath("/admin");

  // Email the admin one-click approve/reject links (best-effort).
  try {
    const { data: brand } = await supabase
      .from("brands")
      .select("name")
      .eq("id", brandId)
      .single();
    // Advisory balance for the admin's approval decision; never blocks the email.
    let brandBalance: number | null = null;
    try {
      const { getBrandBalance } = await import("./brand-db");
      brandBalance = (await getBrandBalance(brandId)).balance;
    } catch {
      /* fall through with null */
    }
    const { notifyCampaignSubmitted } = await import("./admin-email");
    // Built as a variable (not a fresh literal) so this stays type-safe
    // whether or not lib/admin-email has picked up the brandBalance field yet.
    const emailInput = {
      id: (data as any).id as string,
      name,
      brandName: (brand as any)?.name ?? "A brand",
      ratePer100k: input.ratePer100k,
      platforms: input.platforms.map(String),
      budgetCap: input.budgetCap ?? null,
      brandBalance,
    };
    await notifyCampaignSubmitted(emailInput);
  } catch {
    /* admin email is best-effort; the campaign is already saved */
  }

  return { slug: (data as any).slug as string };
}

export interface CampaignSettingsPatch {
  name?: string;
  coverUrl?: string | null;
  ratePer100k?: number;
  budgetCap?: number | null;
  showBudgetProgress?: boolean;
  minViewsPerPost?: number;
  minViewsTotal?: number;
  /** As typed ("1M", "200K") or a number. Sent only when changed. */
  maxPaidViews?: string | number;
  platforms?: Platform[];
  rules?: string;
  category?: string;
  daysLeft?: number;
  eligibilityType?: EligibilityType;
  minFollowers?: number | null;
  minAvgViews?: number | null;
  visibilityMinFollowers?: number | null;
  rateTiers?: RateTier[];
  promoFormats?: string[];
  aspectRatios?: string[];
  minDurationSec?: number | null;
  maxDurationSec?: number | null;
  requiredHashtags?: string[];
  requiredTags?: string[];
  sourceMaterialUrl?: string | null;
  resourceLinks?: ResourceLink[];
  minClipsExpected?: number;
  requiresPreapproval?: boolean;
  payoutMethods?: PayoutMethod[];
}

/** Brand edits settings on their own campaign (pending or live). */
async function updateCampaignSettings__impl(campaignId: string, patch: CampaignSettingsPatch) {
  const { supabase, brandId } = await requireBrand();
  const id = await ownCampaign(supabase, brandId, campaignId);
  const update: Record<string, any> = {};
  if (patch.name !== undefined) {
    const n = patch.name.trim();
    if (n.length < 3) throw new Error("Name must be 3+ characters.");
    update.name = n;
  }
  if (patch.coverUrl !== undefined)
    update.cover_url = cleanOptionalUrl(patch.coverUrl, "Cover image link");
  if (patch.ratePer100k !== undefined) {
    if (!(patch.ratePer100k > 0)) throw new Error("Rate must be positive.");
    update.rate_per_100k = patch.ratePer100k;
  }
  if (patch.budgetCap !== undefined) update.budget_cap = patch.budgetCap;
  if (patch.showBudgetProgress !== undefined || patch.budgetCap !== undefined) {
    // The switch needs a budget: clearing the cap turns it off, so adding one
    // later never brings the bar back by itself. A database without 045 reads
    // as "off, unchanged" here and is left alone.
    const { data: saved } = await supabase.from("campaigns").select("budget_cap, show_budget_progress").eq("id", id).single();
    const cap = patch.budgetCap !== undefined ? patch.budgetCap : saved?.budget_cap;
    const show = patch.showBudgetProgress ?? saved?.show_budget_progress;
    const next = wantsBudgetProgress(show, cap);
    if (next !== Boolean(saved?.show_budget_progress)) update.show_budget_progress = next;
  }
  if (patch.minViewsPerPost !== undefined)
    update.min_views_per_post = Math.max(0, Math.floor(patch.minViewsPerPost));
  if (patch.minViewsTotal !== undefined)
    update.min_views_total = Math.max(0, Math.floor(patch.minViewsTotal));
  if (patch.maxPaidViews !== undefined || patch.minViewsPerPost !== undefined) {
    // The cap can't sit below the per-post minimum, whichever of the two is edited.
    const { data: saved } = await supabase.from("campaigns").select("min_views_per_post, max_paid_views_per_clip").eq("id", id).single();
    const minPerPost = update.min_views_per_post ?? Number(saved?.min_views_per_post ?? 0);
    const cap = patch.maxPaidViews ?? saved?.max_paid_views_per_clip;
    if (cap != null) {
      const clean = cleanViewCap(cap, minPerPost);
      if (patch.maxPaidViews !== undefined) update.max_paid_views_per_clip = clean;
    }
  }
  if (patch.platforms !== undefined) {
    update.platforms = checkPlatforms(patch.platforms);
  }
  if (patch.rules !== undefined) update.rules = patch.rules;
  if (patch.category !== undefined) update.category = patch.category || "Other";
  if (patch.daysLeft !== undefined)
    update.days_left = Math.max(1, Math.min(365, Math.floor(patch.daysLeft)));
  if (patch.eligibilityType !== undefined) {
    const valid: EligibilityType[] = ["open", "followers", "engagement", "invite_only"];
    if (!valid.includes(patch.eligibilityType)) throw new Error("Invalid eligibility type.");
    update.eligibility_type = patch.eligibilityType;
  }
  if (patch.minFollowers !== undefined)
    update.min_followers = patch.minFollowers == null ? null : Math.max(0, Math.floor(patch.minFollowers));
  if (patch.minAvgViews !== undefined)
    update.min_avg_views = patch.minAvgViews == null ? null : Math.max(0, Math.floor(patch.minAvgViews));
  if (patch.visibilityMinFollowers !== undefined)
    update.visibility_min_followers = cleanVisibilityMinFollowers(patch.visibilityMinFollowers);
  if (patch.promoFormats !== undefined) {
    if (patch.promoFormats.length === 0) throw new Error("Pick at least one promotion format.");
    update.promo_formats = patch.promoFormats;
  }
  if (patch.aspectRatios !== undefined)
    update.aspect_ratios = patch.aspectRatios.length > 0 ? patch.aspectRatios : ["9:16"];
  if (patch.minDurationSec !== undefined) update.min_duration_sec = patch.minDurationSec;
  if (patch.maxDurationSec !== undefined) update.max_duration_sec = patch.maxDurationSec;
  if (patch.requiredHashtags !== undefined) update.required_hashtags = patch.requiredHashtags;
  if (patch.requiredTags !== undefined) update.required_tags = patch.requiredTags;
  if (patch.sourceMaterialUrl !== undefined)
    update.source_material_url = cleanOptionalUrl(patch.sourceMaterialUrl, "Source material link");
  if (patch.resourceLinks !== undefined) update.resource_links = cleanResourceLinks(patch.resourceLinks);
  if (patch.minClipsExpected !== undefined)
    update.min_clips_expected = Math.max(1, Math.floor(patch.minClipsExpected));
  if (patch.requiresPreapproval !== undefined) update.requires_preapproval = patch.requiresPreapproval;
  // Display-only for clippers (no payout math reads it), so it stays editable
  // after approval, unlike the rate.
  if (patch.payoutMethods !== undefined)
    Object.assign(update, payoutMethodColumns(cleanPayoutMethods(patch.payoutMethods)));
  // Checked before anything is saved: a bad tier must not leave the old ones deleted.
  const tiers = patch.rateTiers === undefined ? undefined : cleanRateTiers(patch.rateTiers);
  if (Object.keys(update).length === 0 && tiers === undefined) return;
  if (Object.keys(update).length > 0) {
    let { error } = await supabase.from("campaigns").update(update).eq("id", id);
    // Pre-026 database and no links to save: drop the field, keep the edit.
    if (error && /resource_links/.test(error.message) && Array.isArray(update.resource_links) && update.resource_links.length === 0) {
      delete update.resource_links;
      ({ error } = Object.keys(update).length > 0 ? await supabase.from("campaigns").update(update).eq("id", id) : { error: null });
    }
    if (error) throw new Error(settingsSaveError(error.message));
  }
  // Replace rate tiers wholesale (simplest correct semantics for an edit form).
  if (tiers !== undefined) {
    const { error: delError } = await supabase.from("campaign_rate_tiers").delete().eq("campaign_id", id);
    if (delError) throw new Error(delError.message);
    if (tiers.length > 0) {
      const { error: insError } = await supabase.from("campaign_rate_tiers").insert(
        tiers.map((t) => ({ campaign_id: id, ...t }))
      );
      if (insError) throw new Error(insError.message);
    }
  }
  // A new view cap, budget or tier changes what is owed now: refresh the owed
  // total the budget checks read (and pause the campaign if it is over budget)
  // instead of waiting for the daily scan.
  if (update.max_paid_views_per_clip !== undefined || update.budget_cap !== undefined || tiers !== undefined) {
    try {
      const { errors } = await enforceLimits(adminDb(), [id]);
      if (errors.length > 0) console.error("[brand-actions] limits after settings change:", id, errors.join("; "));
    } catch (e) {
      console.error("[brand-actions] limits after settings change failed:", id, e);
    }
  }
  revalidatePath("/brand", "layout");
}

async function pauseCampaign__impl(campaignId: string) {
  const { supabase, brandId } = await requireBrand();
  const id = await ownCampaign(supabase, brandId, campaignId);
  const { error } = await supabase
    .from("campaigns")
    .update({ status: "paused" })
    .eq("id", id)
    .eq("status", "active");
  if (error) throw new Error(error.message);
  revalidatePath("/brand", "layout");
}


/** Everything the brand has been charged or owes, against what it has paid in. */
async function outOfFunds(brandId: string): Promise<boolean> {
  const db = adminDb();
  const spent = await brandSpend(db, brandId);
  const { data: topups, error: topupsError } = await db.from("brand_topups").select("amount").eq("brand_id", brandId);
  if (topupsError) throw new Error(topupsError.message);
  const funded = (topups ?? []).reduce((s: number, t: any) => s + Number(t.amount ?? 0), 0);
  return spent > 0 && spent >= funded;
}

async function resumeCampaign__impl(campaignId: string) {
  const { supabase, brandId } = await requireBrand();
  const id = await ownCampaign(supabase, brandId, campaignId);
  // 0 days = ended (time or budget ran out). Resuming would make it "active"
  // while clipper cards still read Ended, so ask for more days first.
  const { data: row, error: readError } = await supabase
    .from("campaigns")
    .select("days_left, budget_cap")
    .eq("id", id)
    .single();
  if (readError || !row) throw new Error(readError?.message ?? "Campaign not found.");
  if (Number((row as any).days_left ?? 0) <= 0) {
    throw new Error("This campaign has ended. Add days in Settings (and raise the budget cap if it ran out), then resume.");
  }
  // Same rules as lib/campaign-limits: without them, a campaign resumed with
  // new days but the old cap or no funds would earn until the next daily check.
  const cap = Number((row as any).budget_cap ?? 0);
  if (cap > 0 && (await campaignSpend(adminDb(), id)) >= cap) {
    throw new Error("This campaign has reached its budget cap. Raise the cap in Settings, then resume.");
  }
  if (await outOfFunds(brandId)) {
    throw new Error("Your account's funds are used up. Add funds, then resume the campaign.");
  }
  const { error } = await supabase
    .from("campaigns")
    .update({ status: "active" })
    .eq("id", id)
    .eq("status", "paused");
  if (error) throw new Error(error.message);
  revalidatePath("/brand", "layout");
}

// ---------- billing ----------

export interface TopupRequestInput {
  amount: number;
  reference: string;
}

/**
 * Brand requests a top-up: emails the admin, who verifies the payment and
 * records it in brand_topups via a signed email link. Nothing is written to
 * brand_topups here — the ledger only changes through the admin flow.
 */
async function requestTopup__impl(input: TopupRequestInput) {
  const { brandId, brand } = await requireBrand();
  const amount = input.amount;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Enter a top-up amount greater than $0.");
  }
  if (amount > 100000) {
    throw new Error(
      "Top-up requests are capped at $100,000 — contact your account manager for larger amounts."
    );
  }
  const reference = (input.reference ?? "").trim().slice(0, 120);

  // Durable record first: insert an in-app notification for the admin so the
  // request is visible in the admin UI even if email is down (no RESEND_API_KEY).
  // This never fails the request — the email below is the fail-loud part.
  try {
    const db = adminDb();
    const { data: adminProfile } = await db
      .from("profiles")
      .select("id")
      .eq("email", ADMIN_EMAIL)
      .maybeSingle();
    const adminId = (adminProfile as any)?.id;
    if (adminId) {
      await insertNotificationInternal(
        adminId,
        "topup_request",
        `Top-up request: ${brand.name} — $${amount.toLocaleString()}`,
        `${brand.name} requested a top-up of $${amount.toLocaleString()}${reference ? ` (ref: ${reference})` : ""}. Arrange payment with them, then record it in Admin → Billing.`
      );
    }
  } catch {
    // Notification is best-effort; the email attempt below decides success.
  }

  // Fail LOUD: sendAdminEmail returns false (never throws) when RESEND_API_KEY
  // is missing, so a bare await would report success while nothing was sent.
  if (!process.env.RESEND_API_KEY) {
    throw new Error(
      "Top-up requests are temporarily unavailable — please contact your account manager directly to arrange funding."
    );
  }
  try {
    // Dynamic import: lib/admin-email is edited by another agent; never
    // break the billing page if it's mid-edit.
    const mod = (await import("@/lib/admin-email")) as any;
    const notifyTopupRequest = mod?.notifyTopupRequest;
    if (typeof notifyTopupRequest !== "function") {
      throw new Error("Top-up request email is not available yet.");
    }
    await notifyTopupRequest({ brandId, brandName: brand.name, amount, reference });
  } catch (e: any) {
    // Preserve our own fail-loud error; wrap anything else.
    if (e?.message?.includes("temporarily unavailable")) throw e;
    throw new Error("Could not send the request — try again.");
  }
  revalidatePath("/brand/billing");
  return { ok: true };
}

// ---------- bounties ----------

async function ownBounty(supabase: any, brandId: string, bountyId: string) {
  const { data, error } = await supabase
    .from("bounties")
    .select("id, campaigns!inner(brand_id)")
    .eq("id", bountyId)
    .single();
  if (error || !data || (data as any).campaigns?.brand_id !== brandId) {
    throw new Error("Bounty not found.");
  }
  return bountyId;
}

async function createBounty__impl(
  campaignId: string,
  input: { name: string; ratePer100k: number; requirements?: string; budgetCap?: number | null }
) {
  const { supabase, brandId } = await requireBrand();
  const id = await ownCampaign(supabase, brandId, campaignId);
  const name = input.name.trim();
  if (name.length < 3) throw new Error("Name the bounty (3+ characters).");
  if (!(input.ratePer100k > 0)) throw new Error("Set a rate per 100k views.");
  const { error } = await supabase.from("bounties").insert({
    campaign_id: id,
    name,
    rate_per_100k: input.ratePer100k,
    requirements: input.requirements?.trim() || null,
    budget_cap: input.budgetCap ?? null,
    is_active: true,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/brand", "layout");
}

async function toggleBounty__impl(bountyId: string, isActive: boolean) {
  const { supabase, brandId } = await requireBrand();
  const id = await ownBounty(supabase, brandId, bountyId);
  const { error } = await supabase.from("bounties").update({ is_active: isActive }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/brand", "layout");
}

async function deleteBounty__impl(bountyId: string) {
  const { supabase, brandId } = await requireBrand();
  const id = await ownBounty(supabase, brandId, bountyId);
  const { error } = await supabase.from("bounties").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/brand", "layout");
}

// ---------- brand profile ----------

async function updateBrandProfile__impl(input: {
  name: string;
  logoUrl?: string;
  contactEmail?: string;
}) {
  const { supabase, brandId } = await requireBrand();
  const name = input.name.trim();
  if (name.length < 2) throw new Error("Brand name must be 2+ characters.");
  const { error } = await supabase
    .from("brands")
    .update({
      name,
      logo_url: cleanOptionalUrl(input.logoUrl, "Logo link"),
      contact_email: input.contactEmail?.trim() || null,
    })
    .eq("id", brandId);
  if (error) throw new Error(error.message);
  revalidatePath("/brand", "layout");
}

export interface BrandRequestInput {
  companyName: string;
  contactName: string;
  email: string;
  website?: string;
  budgetRange: string;
  message?: string;
}

const BUDGET_RANGES = ["under_1k", "1k_5k", "5k_25k", "25k_plus"];

/** Signed-in user requests brand access. One request per user (upsert). */
async function requestBrandAccess__impl(input: BrandRequestInput) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/brand/login");

  const companyName = input.companyName.trim();
  const contactName = input.contactName.trim();
  const email = input.email.trim().toLowerCase();
  if (companyName.length < 2) throw new Error("Company name must be 2+ characters.");
  if (contactName.length < 2) throw new Error("Contact name must be 2+ characters.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Enter a valid work email.");
  if (!BUDGET_RANGES.includes(input.budgetRange)) throw new Error("Pick a budget range.");

  const { data: req, error } = await supabase.from("brand_requests").upsert(
    {
      user_id: user.id,
      company_name: companyName,
      contact_name: contactName,
      email,
      website: input.website?.trim() || null,
      budget_range: input.budgetRange,
      message: input.message?.trim() || null,
      status: "pending",
      reviewed_at: null,
    },
    { onConflict: "user_id" }
  ).select("id").single();
  if (error) throw new Error(error.message);

  // Email the admin one-click approve/reject links (best-effort).
  try {
    const { notifyBrandRequest } = await import("./admin-email");
    await notifyBrandRequest({
      id: (req as any)?.id as string,
      company: companyName,
      contact: contactName,
      email,
      website: input.website?.trim() || null,
      budget: input.budgetRange,
      message: input.message?.trim() || null,
    });
  } catch {
    /* admin email is best-effort; the request is already saved */
  }
}

/** Current user's brand request, if any. */
export async function getMyBrandRequest() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from("brand_requests")
    .select("status, company_name, created_at")
    .eq("user_id", user.id)
    .maybeSingle();
  return data as { status: string; company_name: string; created_at: string } | null;
}

/**
 * First-login onboarding: set the brand (company) name and the operator's
 * own display name separately, then mark onboarding complete. The modal
 * only appears when brands.onboarding_completed is false.
 */
async function completeBrandOnboarding__impl(brandName: string, userName: string) {
  const { supabase, brandId } = await requireBrand();
  const cleanBrand = brandName.trim();
  const cleanUser = userName.trim();
  if (!cleanBrand || !cleanUser) throw new Error("Please fill in both names.");

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in.");

  const { error: brandError } = await supabase
    .from("brands")
    .update({ name: cleanBrand, onboarding_completed: true })
    .eq("id", brandId);
  if (brandError) throw new Error(brandError.message);

  const { error: profileError } = await supabase
    .from("profiles")
    .update({ display_name: cleanUser })
    .eq("id", user.id);
  if (profileError) throw new Error(profileError.message);

  revalidatePath("/brand");
}

// ── Client-facing wrappers ──────────────────────────────────
// Failures come back as data (see lib/action-result.ts) so the real
// message survives production builds. Callers: `await call(action(...))`.

export async function createCampaignBrief(...args: Parameters<typeof createCampaignBrief__impl>) {
  return attempt(() => createCampaignBrief__impl(...args));
}

export async function updateCampaignSettings(...args: Parameters<typeof updateCampaignSettings__impl>) {
  return attempt(() => updateCampaignSettings__impl(...args));
}

export async function pauseCampaign(...args: Parameters<typeof pauseCampaign__impl>) {
  return attempt(() => pauseCampaign__impl(...args));
}

export async function resumeCampaign(...args: Parameters<typeof resumeCampaign__impl>) {
  return attempt(() => resumeCampaign__impl(...args));
}

export async function requestTopup(...args: Parameters<typeof requestTopup__impl>) {
  return attempt(() => requestTopup__impl(...args));
}

export async function createBounty(...args: Parameters<typeof createBounty__impl>) {
  return attempt(() => createBounty__impl(...args));
}

export async function toggleBounty(...args: Parameters<typeof toggleBounty__impl>) {
  return attempt(() => toggleBounty__impl(...args));
}

export async function deleteBounty(...args: Parameters<typeof deleteBounty__impl>) {
  return attempt(() => deleteBounty__impl(...args));
}

export async function updateBrandProfile(...args: Parameters<typeof updateBrandProfile__impl>) {
  return attempt(() => updateBrandProfile__impl(...args));
}

export async function requestBrandAccess(...args: Parameters<typeof requestBrandAccess__impl>) {
  return attempt(() => requestBrandAccess__impl(...args));
}

export async function completeBrandOnboarding(...args: Parameters<typeof completeBrandOnboarding__impl>) {
  return attempt(() => completeBrandOnboarding__impl(...args));
}
