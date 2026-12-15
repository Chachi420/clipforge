"use server";


import { attempt } from "./action-result";
import { requireFlagReason } from "./clip-status";
import { approvalBlock, fillPageName, payoutBlock, type ClipPage } from "./clip-approval";
import { isPostTaken, POST_TAKEN_MESSAGE } from "@/lib/duplicate-post";
import { parseResourceLinks } from "./resource-links";
import { payoutMethodsOf } from "./campaign-payout-methods";
import { planUpdate, statusLabel, type AdminFeedbackItem, type FeedbackStatus } from "./feedback";
import { announceCampaign, announceClipApproved } from "./discord/notify";
import { adminDb } from "./admin-db";
import { alreadyOwnedMessage, isUniqueViolation, verifiedByAnotherUser } from "./account-ownership";
import { insertNotificationInternal, logAdminActionInternal } from "./admin-internal";
import { revalidatePath } from "next/cache";
import { getSessionUser } from "./auth";
import { isAdminUser, ADMIN_EMAIL } from "./admin";
import type { Bounty, Campaign, EligibilityType } from "./types";
import { readInChunks } from "./payout-views";
import { brandCost, roundCents } from "./payout-math";
import { toCampaignStats, type CampaignAdminStats, type StatsRow } from "./admin-campaign-stats";

/** Actor label for panel actions — the gate guarantees this is the admin. */
const PANEL_ACTOR = ADMIN_EMAIL;

/** Throws unless the caller is the admin: signed in with the single
 *  authorized Google account (see lib/admin.ts). No role-based backdoor. */
async function requireAdmin() {
  const user = await getSessionUser();
  if (!user || !isAdminUser(user)) throw new Error("Not authorized");
  return user;
}

export interface PendingVerification {
  id: string;
  platform: string;
  handle: string;
  verificationCode: string;
  followerCount: number;
  connectedAt: string;
  userEmail: string;
  displayName: string;
}

export async function getPendingVerifications(): Promise<PendingVerification[]> {
  await requireAdmin();
  const db = adminDb();
  const { data, error } = await db
    .from("social_accounts")
    .select(
      "id, platform, handle, verification_code, follower_count, connected_at, profiles!inner(email, display_name)"
    )
    .eq("verified", false)
    .order("connected_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({
    id: r.id,
    platform: r.platform,
    handle: r.handle,
    verificationCode: r.verification_code ?? "",
    followerCount: r.follower_count ?? 0,
    connectedAt: (r.connected_at ?? "").slice(0, 10),
    userEmail: r.profiles?.email ?? "",
    displayName: r.profiles?.display_name ?? "",
  }));
}

/** Approve a pending account: marks it verified with the given follower count. */
async function approveAccount__impl(id: string, followerCount: number) {
  await requireAdmin();
  const db = adminDb();
  const { data: acct } = await db
    .from("social_accounts")
    .select("platform, handle, user_id")
    .eq("id", id)
    .single();
  const owned = acct as { platform: string; handle: string; user_id: string } | null;
  if (owned && (await verifiedByAnotherUser(db, owned.platform, owned.handle, owned.user_id))) {
    throw new Error(alreadyOwnedMessage(owned.handle));
  }
  const { error } = await db
    .from("social_accounts")
    .update({
      verified: true,
      verified_at: new Date().toISOString(),
      follower_count: Math.max(0, Math.floor(Number(followerCount) || 0)),
    })
    .eq("id", id);
  if (isUniqueViolation(error)) throw new Error(alreadyOwnedMessage(owned?.handle ?? "This account"));
  if (error) throw new Error(error.message);
  await logAdminActionInternal({
    actor: PANEL_ACTOR,
    action: "account.approve",
    targetType: "social_account",
    targetId: id,
    summary: `Verified ${(acct as any)?.platform ?? ""} account ${(acct as any)?.handle ?? id}`,
    metadata: { followerCount: Math.max(0, Math.floor(Number(followerCount) || 0)) },
  });
  if ((acct as any)?.user_id) {
    await insertNotificationInternal(
      (acct as any).user_id,
      "account_verified",
      `${(acct as any)?.platform ?? "Social"} account verified`,
      `${(acct as any)?.handle ?? ""} is now verified. Its followers count toward campaign requirements and bonus rates.`
    );
  }
  revalidatePath("/admin/verifications");
}

/** Reject a pending account: removes it (user can re-add). */
async function rejectAccount__impl(id: string) {
  await requireAdmin();
  const db = adminDb();
  const { data: acct } = await db
    .from("social_accounts")
    .select("platform, handle, user_id")
    .eq("id", id)
    .single();
  const { error } = await db.from("social_accounts").delete().eq("id", id);
  if (error) throw new Error(error.message);
  await logAdminActionInternal({
    actor: PANEL_ACTOR,
    action: "account.reject",
    targetType: "social_account",
    targetId: id,
    summary: `Rejected ${(acct as any)?.platform ?? ""} account ${(acct as any)?.handle ?? id} (removed)`,
  });
  if ((acct as any)?.user_id) {
    await insertNotificationInternal(
      (acct as any).user_id,
      "account_rejected",
      `${(acct as any)?.platform ?? "Social"} account not verified`,
      "We couldn't verify your account. Check the bio code and try again."
    );
  }
  revalidatePath("/admin/verifications");
}

export interface PendingPayout {
  id: string;
  userEmail: string;
  displayName: string;
  campaignName: string;
  cycleNumber: number;
  period: string;
  amount: number;
  method: string | null;
  address: string | null;
  totalViews: number;
  totalClips: number;
}

export async function getPendingPayouts(): Promise<PendingPayout[]> {
  await requireAdmin();
  const db = adminDb();
  const { data, error } = await db
    .from("payouts")
    .select(
      "id, estimated_amount, method, address, total_views, total_clips, profiles!inner(email, display_name), payout_cycles!inner(cycle_number, period_start, period_end, campaigns!inner(name))"
    )
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => {
    const c = r.payout_cycles;
    return {
      id: r.id,
      userEmail: r.profiles?.email ?? "",
      displayName: r.profiles?.display_name ?? "",
      campaignName: c?.campaigns?.name ?? "",
      cycleNumber: c?.cycle_number ?? 0,
      period: `${c?.period_start ?? ""} → ${c?.period_end ?? ""}`,
      amount: Number(r.estimated_amount ?? 0),
      method: r.method ?? null,
      address: r.address ?? null,
      totalViews: r.total_views ?? 0,
      totalClips: r.total_clips ?? 0,
    };
  });
}

/** Mark a payout as paid: status='paid', final_amount=estimated_amount. Notifies the clipper. */
async function markPayoutPaid__impl(id: string) {
  await requireAdmin();
  const db = adminDb();
  const { data: row, error: readError } = await db
    .from("payouts")
    .select("estimated_amount, user_id")
    .eq("id", id)
    .single();
  if (readError) throw new Error(readError.message);
  const block = await payoutBlock(db, id);
  if (block) throw new Error(block);
  const { data: marked, error } = await db
    .from("payouts")
    .update({ status: "paid", final_amount: Number(row?.estimated_amount ?? 0) })
    .eq("id", id)
    .eq("status", "pending")
    .select("id");
  if (error) throw new Error(error.message);
  if (!marked || marked.length === 0) {
    throw new Error("This payout is no longer waiting (already paid or rejected). Refresh the page.");
  }
  await logAdminActionInternal({
    actor: PANEL_ACTOR,
    action: "payout.mark_paid",
    targetType: "payout",
    targetId: id,
    summary: `Marked payout $${Number(row?.estimated_amount ?? 0).toFixed(2)} as paid`,
    metadata: { amount: Number(row?.estimated_amount ?? 0) },
  });
  if ((row as any)?.user_id) {
    await notifyUser(
      (row as any).user_id,
      "payout_settled",
      "Payout settled!",
      `Your payout of $${Number(row?.estimated_amount ?? 0).toFixed(2)} has been marked as paid.`
    );
  }
  revalidatePath("/admin/payouts");
}

export interface PendingCampaign {
  id: string;
  slug: string;
  name: string;
  type: string;
  category: string;
  ratePer100k: number;
  budgetCap: number | null;
  platforms: string[];
  brandName: string;
  brandEmail: string;
  createdAt: string;
}

/** Campaigns awaiting approval (status='pending'), with their brand. */
export async function getPendingCampaigns(): Promise<PendingCampaign[]> {
  await requireAdmin();
  const db = adminDb();
  const { data, error } = await db
    .from("campaigns")
    .select(
      "id, slug, name, type, category, rate_per_100k, budget_cap, platforms, created_at, brands!inner(name, contact_email)"
    )
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    type: r.type,
    category: r.category,
    ratePer100k: Number(r.rate_per_100k ?? 0),
    budgetCap: r.budget_cap != null ? Number(r.budget_cap) : null,
    platforms: r.platforms ?? [],
    brandName: r.brands?.name ?? "—",
    brandEmail: r.brands?.contact_email ?? "",
    createdAt: (r.created_at ?? "").slice(0, 10),
  }));
}

type AdminDb = ReturnType<typeof adminDb>;

function rowsOrThrow<T>(what: string, res: { data: T[] | null; error: { message: string } | null }): T[] {
  if (res.error) throw new Error(`${what} failed: ${res.error.message}`);
  return res.data ?? [];
}

/** admin_campaign_stats (migration 038) for many campaigns, keyed by campaign id. */
async function campaignStatsRows(db: AdminDb, ids: string[]): Promise<Map<string, StatsRow>> {
  const out = new Map<string, StatsRow>();
  const CHUNK = 500;
  const calls: Promise<StatsRow[]>[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    calls.push(
      (async () =>
        rowsOrThrow<StatsRow>(
          "campaign stats",
          await db.rpc("admin_campaign_stats", { p_campaign_ids: ids.slice(i, i + CHUNK) })
        ))()
    );
  }
  for (const rows of await Promise.all(calls)) for (const r of rows) out.set(r.campaign_id, r);
  return out;
}

export interface BrandLedger {
  funded: number;
  spent: number;
  balance: number;
}

/** Wallet for many brands in a fixed number of queries, however many brands:
 *  funded = sum(brand_topups.amount); spent = what each campaign owes clippers
 *  plus its own fee (brandCost, the same rule as lib/brand-spend.ts). */
async function getBrandLedgers(db: AdminDb, brandIds: string[]): Promise<Record<string, BrandLedger>> {
  const out: Record<string, BrandLedger> = {};
  for (const id of brandIds) out[id] = { funded: 0, spent: 0, balance: 0 };
  if (brandIds.length === 0) return out;
  const [topups, campaigns] = await Promise.all([
    readInChunks<any>(brandIds, async (chunk, from, to) =>
      rowsOrThrow("top-ups", await db.from("brand_topups").select("id, brand_id, amount").in("brand_id", chunk).order("id").range(from, to))
    ),
    readInChunks<any>(brandIds, async (chunk, from, to) =>
      rowsOrThrow("brand campaigns", await db.from("campaigns").select("id, brand_id, platform_take_rate").in("brand_id", chunk).order("id").range(from, to))
    ),
  ]);
  for (const t of topups) out[t.brand_id].funded += Number(t.amount ?? 0);
  const stats = await campaignStatsRows(db, campaigns.map((c) => c.id));
  for (const c of campaigns) {
    out[c.brand_id].spent += brandCost(Number(stats.get(c.id)?.committed ?? 0), c.platform_take_rate);
  }
  for (const id of brandIds) out[id].balance = out[id].funded - out[id].spent;
  return out;
}

async function getBrandBalance(db: AdminDb, brandId: string): Promise<BrandLedger> {
  return (await getBrandLedgers(db, [brandId]))[brandId];
}

/** Approve a pending campaign brief → status='active'.
 *  Balance gate: a campaign can't go live if its brand has $0 available. */
async function approveCampaign__impl(id: string) {
  const user = await requireAdmin();
  const db = adminDb();
  const { data: camp } = await db
    .from("campaigns")
    .select("id, brand_id, status, name")
    .eq("id", id)
    .eq("status", "pending")
    .maybeSingle();
  if (!camp) throw new Error("This campaign is no longer pending (it may already have been approved or rejected). Refresh the page.");
  const [{ balance }, { data: brand }] = await Promise.all([
    getBrandBalance(db, (camp as any).brand_id),
    db.from("brands").select("owner_id, status").eq("id", (camp as any).brand_id).maybeSingle(),
  ]);
  if ((brand as any)?.status === "suspended") {
    throw new Error("This brand is suspended. Reactivate the brand first, then approve the campaign.");
  }
  if (balance <= 0) {
    throw new Error(
      `Cannot approve yet: this brand's balance is ${balance < 0 ? "-" : ""}$${Math.abs(balance).toFixed(2)}. Record their payment in Admin → Billing first, then approve.`
    );
  }
  const approve = (patch: Record<string, unknown>) =>
    db.from("campaigns").update(patch).eq("id", id).eq("status", "pending").select("id");
  let { data: updated, error } = await approve({
    status: "active",
    reviewed_by: user.id,
    reviewed_at: new Date().toISOString(),
  });
  // A live database whose migrations lag the code may lack the review
  // columns (009): going live matters more than recording the reviewer.
  if (error && /reviewed_(by|at)/.test(error.message)) {
    ({ data: updated, error } = await approve({ status: "active" }));
  }
  if (error) throw new Error(`Could not approve the campaign: ${error.message}`);
  if (!updated || updated.length === 0) {
    throw new Error("This campaign is no longer pending (it may already have been approved). Refresh the page.");
  }
  await logAdminActionInternal({
    actor: PANEL_ACTOR,
    action: "campaign.approve",
    targetType: "campaign",
    targetId: id,
    summary: `Approved campaign “${(camp as any).name ?? id}” (now live)`,
  });
  // Notify the brand owner.
  if ((brand as any)?.owner_id) {
    await insertNotificationInternal(
      (brand as any).owner_id,
      "campaign_approved",
      `Campaign is live: ${(camp as any).name}`,
      "Your campaign brief was approved and is now accepting clips."
    );
  }
  announceCampaign(id);
  revalidatePath("/admin");
  revalidatePath("/brand", "layout");
}

/** Reject a pending campaign brief. Rejection deletes the brief so the brand
 *  can submit a corrected one; the reason is surfaced via notification. */
async function rejectCampaign__impl(id: string, reason: string) {
  await requireAdmin();
  const db = adminDb();
  const { data: row } = await db
    .from("campaigns")
    .select("id, brand_id, name")
    .eq("id", id)
    .eq("status", "pending")
    .single();
  if (!row) throw new Error("Pending campaign not found.");
  const { error } = await db.from("campaigns").delete().eq("id", id);
  if (error) throw new Error(error.message);
  await logAdminActionInternal({
    actor: PANEL_ACTOR,
    action: "campaign.reject",
    targetType: "campaign",
    targetId: id,
    summary: `Rejected campaign brief “${(row as any).name ?? id}” (removed)`,
    metadata: { reason: reason.trim() || null },
  });
  // Notify the brand owner.
  const { data: brand } = await db
    .from("brands")
    .select("owner_id")
    .eq("id", (row as any).brand_id)
    .single();
  if ((brand as any)?.owner_id) {
    await insertNotificationInternal(
      (brand as any).owner_id,
      "campaign_rejected",
      `Campaign brief not approved: ${(row as any).name}`,
      reason.trim() || "Please revise the brief and resubmit."
    );
  }
  revalidatePath("/admin");
  revalidatePath("/brand", "layout");
}

export interface BrandTopupRow {
  id: string;
  brandId: string;
  brandName: string;
  amount: number;
  method: string | null;
  reference: string | null;
  createdAt: string;
}

/** One top-up above this is almost certainly a typo (the brand form caps requests at $100,000). */
const MAX_TOPUP_USD = 1_000_000;
/** The same brand and amount inside this window is treated as a double submit. */
const DUPLICATE_TOPUP_WINDOW_MS = 2 * 60 * 1000;

/** Record a manual top-up for a brand (v1: admin records after receiving funds). */
async function recordTopup__impl(input: {
  brandId: string;
  amount: number;
  method?: string;
  reference?: string;
}) {
  const user = await requireAdmin();
  const amount = roundCents(Number(input.amount));
  if (!(amount > 0)) throw new Error("Amount must be positive.");
  if (amount > MAX_TOPUP_USD) {
    throw new Error(`A single top-up can be at most $${MAX_TOPUP_USD.toLocaleString("en-US")}. Check for a typo, or record it in parts.`);
  }
  const db = adminDb();
  const { data: brand } = await db.from("brands").select("id").eq("id", input.brandId).single();
  if (!brand) throw new Error("Brand not found.");
  // A double click or a retry after a slow response must not credit the brand twice.
  const since = new Date(Date.now() - DUPLICATE_TOPUP_WINDOW_MS).toISOString();
  const { data: recent, error: recentError } = await db
    .from("brand_topups")
    .select("id")
    .eq("brand_id", input.brandId)
    .eq("amount", amount)
    .gte("created_at", since)
    .limit(1);
  if (recentError) throw new Error(recentError.message);
  if ((recent ?? []).length > 0) {
    throw new Error("The same amount was just recorded for this brand. Check the list below before recording it again.");
  }
  const { error } = await db.from("brand_topups").insert({
    brand_id: input.brandId,
    amount,
    method: input.method?.trim() || null,
    reference: input.reference?.trim() || null,
    recorded_by: user.id,
  });
  if (error) throw new Error(error.message);
  await logAdminActionInternal({
    actor: PANEL_ACTOR,
    action: "topup.record",
    targetType: "brand",
    targetId: input.brandId,
    summary: `Recorded $${amount.toFixed(2)} top-up${input.reference?.trim() ? ` (ref: ${input.reference.trim()})` : ""}`,
    metadata: { amount, method: input.method?.trim() || null, reference: input.reference?.trim() || null },
  });
  revalidatePath("/admin");
  revalidatePath("/brand", "layout");
}

/** Recent top-ups across brands (admin view). */
export async function getRecentTopups(limit = 50): Promise<BrandTopupRow[]> {
  await requireAdmin();
  const db = adminDb();
  const { data, error } = await db
    .from("brand_topups")
    .select("id, brand_id, amount, method, reference, created_at, brands!inner(name)")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({
    id: r.id,
    brandId: r.brand_id,
    brandName: r.brands?.name ?? "—",
    amount: Number(r.amount ?? 0),
    method: r.method ?? null,
    reference: r.reference ?? null,
    createdAt: (r.created_at ?? "").slice(0, 16).replace("T", " "),
  }));
}

/** All brands (for admin selectors). */
export interface BrandOption {
  id: string;
  name: string;
  /** Owner's sign-in email — what tells two same-named brands apart. */
  ownerEmail: string;
  contactEmail: string;
  campaignCount: number;
  pendingCampaigns: number;
  balance: number;
  createdAt: string;
}

/** All brands (for admin selectors), with enough detail to tell
 *  same-named brands apart. */
export async function getAllBrands(): Promise<BrandOption[]> {
  await requireAdmin();
  const db = adminDb();
  const { data, error } = await db
    .from("brands")
    .select("id, name, contact_email, owner_id, created_at")
    .order("name");
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as any[];
  const ids = rows.map((r) => r.id);
  const ownerIds = [...new Set(rows.map((r) => r.owner_id).filter(Boolean))];
  const [owners, campaigns, balances] = await Promise.all([
    ownerIds.length ? db.from("profiles").select("id, email").in("id", ownerIds) : Promise.resolve({ data: [] as any[] }),
    ids.length ? db.from("campaigns").select("brand_id, status").in("brand_id", ids) : Promise.resolve({ data: [] as any[] }),
    getBrandLedgers(db, ids),
  ]);
  const emailByOwner: Record<string, string> = {};
  for (const o of (owners.data ?? []) as any[]) emailByOwner[o.id] = o.email ?? "";
  const campCount: Record<string, number> = {};
  const pendingCount: Record<string, number> = {};
  for (const c of (campaigns.data ?? []) as any[]) {
    campCount[c.brand_id] = (campCount[c.brand_id] ?? 0) + 1;
    if (c.status === "pending") pendingCount[c.brand_id] = (pendingCount[c.brand_id] ?? 0) + 1;
  }
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    ownerEmail: emailByOwner[r.owner_id] ?? "",
    contactEmail: r.contact_email ?? "",
    campaignCount: campCount[r.id] ?? 0,
    pendingCampaigns: pendingCount[r.id] ?? 0,
    balance: balances[r.id]?.balance ?? 0,
    createdAt: (r.created_at ?? "").slice(0, 10),
  }));
}

export interface AdminOverview {
  pendingVerifications: number;
  pendingPayouts: number;
  pendingPayoutAmount: number;
  campaigns: number;
  users: number;
  pendingClipReviews: number;
  pendingCampaigns: number;
  liveCampaigns: number;
  clippers: number;
  brands: number;
  clips: number;
  flaggedClips: number;
}

export async function getAdminOverview(): Promise<AdminOverview> {
  await requireAdmin();
  const db = adminDb();
  const [verifs, payouts, campaigns, users, clipReviews, pendingCamps, liveCamps, clippers, brands, clips, flagged] =
    await Promise.all([
      db.from("social_accounts").select("id", { count: "exact", head: true }).eq("verified", false),
      db.from("payouts").select("estimated_amount").eq("status", "pending"),
      db.from("campaigns").select("id", { count: "exact", head: true }),
      db.from("profiles").select("id", { count: "exact", head: true }),
      db.from("clips").select("id", { count: "exact", head: true }).eq("tracking_status", "pending_review"),
      db.from("campaigns").select("id", { count: "exact", head: true }).eq("status", "pending"),
      db.from("campaigns").select("id", { count: "exact", head: true }).eq("status", "active"),
      db.from("profiles").select("id", { count: "exact", head: true }).eq("role", "clipper"),
      db.from("brands").select("id", { count: "exact", head: true }),
      db.from("clips").select("id", { count: "exact", head: true }),
      db.from("clips").select("id", { count: "exact", head: true }).eq("tracking_status", "flagged"),
    ]);
  if (verifs.error) throw new Error(verifs.error.message);
  if (payouts.error) throw new Error(payouts.error.message);
  if (campaigns.error) throw new Error(campaigns.error.message);
  if (users.error) throw new Error(users.error.message);
  if (clipReviews.error) throw new Error(clipReviews.error.message);
  if (pendingCamps.error) throw new Error(pendingCamps.error.message);
  if (liveCamps.error) throw new Error(liveCamps.error.message);
  if (clippers.error) throw new Error(clippers.error.message);
  if (brands.error) throw new Error(brands.error.message);
  if (clips.error) throw new Error(clips.error.message);
  if (flagged.error) throw new Error(flagged.error.message);
  return {
    pendingVerifications: verifs.count ?? 0,
    pendingPayouts: (payouts.data ?? []).length,
    pendingPayoutAmount: (payouts.data ?? []).reduce(
      (s: number, r: any) => s + Number(r.estimated_amount ?? 0),
      0
    ),
    campaigns: campaigns.count ?? 0,
    users: users.count ?? 0,
    pendingClipReviews: clipReviews.count ?? 0,
    pendingCampaigns: pendingCamps.count ?? 0,
    liveCampaigns: liveCamps.count ?? 0,
    clippers: clippers.count ?? 0,
    brands: brands.count ?? 0,
    clips: clips.count ?? 0,
    flaggedClips: flagged.count ?? 0,
  };
}

export interface PendingBrandRequest {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  website: string | null;
  budgetRange: string;
  message: string | null;
  createdAt: string;
}

/** All pending brand access requests, oldest first. */
export async function getPendingBrandRequests(): Promise<PendingBrandRequest[]> {
  await requireAdmin();
  const db = adminDb();
  const { data, error } = await db
    .from("brand_requests")
    .select("id, company_name, contact_name, email, website, budget_range, message, created_at")
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({
    id: r.id,
    companyName: r.company_name,
    contactName: r.contact_name,
    email: r.email,
    website: r.website,
    budgetRange: r.budget_range,
    message: r.message,
    createdAt: r.created_at,
  }));
}

/** Approve a brand request: sets profiles.role='brand' and creates the brands row. */
async function approveBrandRequest__impl(id: string) {
  await requireAdmin();
  const db = adminDb();
  const { data: row } = await db
    .from("brand_requests")
    .select("id, user_id, company_name, contact_name, email")
    .eq("id", id)
    .eq("status", "pending")
    .single();
  if (!row) throw new Error("Pending request not found.");

  const { error: roleErr } = await db
    .from("profiles")
    .update({ role: "brand" })
    .eq("id", (row as any).user_id);
  if (roleErr) throw new Error(roleErr.message);

  const { error: brandErr } = await db.from("brands").upsert(
    {
      owner_id: (row as any).user_id,
      name: (row as any).company_name,
      contact_email: (row as any).email,
    },
    { onConflict: "owner_id" }
  );
  if (brandErr) throw new Error(brandErr.message);

  const { error: reqErr } = await db
    .from("brand_requests")
    .update({ status: "approved", reviewed_at: new Date().toISOString() })
    .eq("id", id);
  if (reqErr) throw new Error(reqErr.message);

  await logAdminActionInternal({
    actor: PANEL_ACTOR,
    action: "brand_request.approve",
    targetType: "brand_request",
    targetId: id,
    summary: `Approved brand request from “${(row as any).company_name ?? id}”`,
  });

  // Notify the brand applicant.
  await insertNotificationInternal(
    (row as any).user_id,
    "brand_approved",
    "Your brand application was approved",
    `Welcome to Wondeed, ${(row as any).company_name ?? "brand"}! You can now create campaigns from your brand dashboard.`
  );

  revalidatePath("/admin");
}

async function rejectBrandRequest__impl(id: string) {
  await requireAdmin();
  const db = adminDb();
  const { data: row } = await db
    .from("brand_requests")
    .select("company_name")
    .eq("id", id)
    .eq("status", "pending")
    .single();
  const { error } = await db
    .from("brand_requests")
    .update({ status: "rejected", reviewed_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "pending");
  if (error) throw new Error(error.message);
  await logAdminActionInternal({
    actor: PANEL_ACTOR,
    action: "brand_request.reject",
    targetType: "brand_request",
    targetId: id,
    summary: `Rejected brand request from “${(row as any)?.company_name ?? id}”`,
  });
  revalidatePath("/admin");
}

// ─────────────────────────────────────────────────────────────
// Admin 3rd side — Clips, Clippers, Brands, Users, full Campaigns.
// Model ported from Wondeed (WondeedSupafire): every clip goes
// through admin approval, clippers can be suspended/reactivated,
// every decision notifies the affected user.
// ─────────────────────────────────────────────────────────────

export async function notifyUser(userId: string, type: string, title: string, body: string) {
  await requireAdmin();
  await insertNotificationInternal(userId, type, title, body);
}

/**
 * Admin-guarded notification insert (same as notifyUser). Server contexts with
 * no session, like the signed email-action route, use insertNotificationInternal
 * from ./admin-internal instead.
 */
export async function insertNotification(userId: string, type: string, title: string, body: string) {
  await requireAdmin();
  await insertNotificationInternal(userId, type, title, body);
}

export interface AuditEntry {
  id: string;
  createdAt: string;
  actor: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
}

/**
 * Record an admin decision in the audit log.
 * Guarded: only callable by admin (server action).
 * Server-side callers with their own auth (HMAC email-action route)
 * should import logAdminActionInternal from ./admin-internal instead.
 */
export async function logAdminAction(input: {
  actor: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  metadata?: Record<string, unknown>;
}) {
  await requireAdmin();
  await logAdminActionInternal(input);
}

/** Latest audit entries for the admin activity viewer. */
export async function getAuditLog(limit = 100): Promise<AuditEntry[]> {
  await requireAdmin();
  const db = adminDb();
  const { data, error } = await db
    .from("admin_audit_log")
    .select("id, created_at, actor, action, target_type, target_id, summary")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({
    id: r.id,
    createdAt: (r.created_at ?? "").slice(0, 16).replace("T", " "),
    actor: r.actor,
    action: r.action,
    targetType: r.target_type,
    targetId: r.target_id,
    summary: r.summary,
  }));
}

// ── Clips ────────────────────────────────────────────────────

export interface AdminClip {
  id: string;
  postUrl: string;
  platform: string;
  handle: string;
  /** The clipper proved they own the page the post is from. */
  ownerVerified: boolean;
  status: string;
  submittedAt: string;
  /** Platform publish time (ISO); null = not known (legacy clip, or the platform couldn't be read). */
  postedAt: string | null;
  /** The note left with the last review decision: why a clip was flagged. */
  reviewNote: string | null;
  clipperId: string;
  clipperName: string;
  clipperEmail: string;
  campaignId: string;
  campaignName: string;
  views: number;
}

/** Latest view count per clip (clip_latest_views, migration 038: one indexed
 *  lookup per clip in the database, never a page of snapshots that can run
 *  past the 1,000-row read limit and leave older clips at 0). */
async function latestViewsByClip(clipIds: string[]): Promise<Record<string, number>> {
  if (clipIds.length === 0) return {};
  const db = adminDb();
  const CHUNK = 500;
  type ViewRow = { clip_id: string; views: number | string };
  const calls: Promise<ViewRow[]>[] = [];
  for (let i = 0; i < clipIds.length; i += CHUNK) {
    calls.push(
      (async () =>
        rowsOrThrow<ViewRow>("clip views", await db.rpc("clip_latest_views", { p_clip_ids: clipIds.slice(i, i + CHUNK) })))()
    );
  }
  const out: Record<string, number> = {};
  for (const rows of await Promise.all(calls)) for (const r of rows) out[r.clip_id] = Number(r.views ?? 0);
  return out;
}

/** All clips, optionally filtered by tracking_status. Newest first. */
export async function getAdminClips(statusFilter?: string): Promise<AdminClip[]> {
  await requireAdmin();
  const db = adminDb();
  let q = db
    .from("clips")
    .select(
      "id, post_url, platform, account_handle, media_verified, tracking_status, submitted_at, posted_at, review_note, user_id, campaign_id, profiles!clips_user_id_fkey!inner(display_name, email), campaigns!inner(name)"
    )
    .order("submitted_at", { ascending: false })
    .limit(500);
  if (statusFilter && statusFilter !== "all") q = q.eq("tracking_status", statusFilter);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const views = await latestViewsByClip((data ?? []).map((r: any) => r.id));
  return (data ?? []).map((r: any) => ({
    id: r.id,
    postUrl: r.post_url,
    platform: r.platform,
    handle: r.account_handle ?? "",
    ownerVerified: r.media_verified === true,
    status: r.tracking_status,
    submittedAt: (r.submitted_at ?? "").slice(0, 16).replace("T", " "),
    postedAt: r.posted_at ?? null,
    reviewNote: r.review_note ?? null,
    clipperId: r.user_id,
    clipperName: r.profiles?.display_name ?? "—",
    clipperEmail: r.profiles?.email ?? "",
    campaignId: r.campaign_id,
    campaignName: r.campaigns?.name ?? "—",
    views: views[r.id] ?? 0,
  }));
}

const CLIP_MOVED = "Another change just moved this clip. Refresh the page and look at it again.";

/** Moves a clip out of the status we just read it in. Matches on that status,
 *  so two admin tabs (or a tab and an email link) can't both act on one clip. */
async function setClipStatus(db: AdminDb, id: string, from: string, patch: Record<string, unknown>) {
  const { data, error } = await db.from("clips").update(patch).eq("id", id).eq("tracking_status", from).select("id");
  if (isPostTaken(error)) throw new Error(POST_TAKEN_MESSAGE);
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(CLIP_MOVED);
}

/**
 * Review a clip. approve: pending_review → tracking (starts earning).
 * reject: pending_review → not_tracking. flag: → flagged (hidden from
 * earnings until reviewed). unflag: flagged → tracking. Every decision
 * notifies the clipper.
 */
async function reviewClip__impl(
  id: string,
  action: "approve" | "reject" | "flag" | "unflag",
  note?: string
) {
  const user = await requireAdmin();
  const db = adminDb();
  const { data: clip } = await db
    .from("clips")
    .select("id, user_id, platform, account_handle, tracking_status, campaigns!inner(name)")
    .eq("id", id)
    .single();
  if (!clip) throw new Error("Clip not found.");
  const cur = (clip as any).tracking_status;
  const now = new Date().toISOString();
  const cleanNote = note?.trim() || null;

  if (action === "approve") {
    if (cur !== "pending_review") throw new Error("Only clips awaiting review can be approved.");
    const block = await approvalBlock(db, clip as unknown as ClipPage);
    if (block) throw new Error(block);
    await setClipStatus(db, id, "pending_review", {
      tracking_status: "tracking", reviewed_by: user.id, reviewed_at: now, review_note: cleanNote,
    });
    await logAdminActionInternal({
      actor: PANEL_ACTOR,
      action: "clip.approve",
      targetType: "clip",
      targetId: id,
      summary: `Approved clip for “${(clip as any).campaigns?.name ?? "the campaign"}” (now tracking)`,
      metadata: { note: cleanNote },
    });
    await notifyUser(
      (clip as any).user_id,
      "clip_approved",
      "Clip approved",
      `Your clip for "${(clip as any).campaigns?.name ?? "the campaign"}" was approved and is now tracking views.`
    );
    announceClipApproved(id);
  } else if (action === "reject") {
    if (cur !== "pending_review") throw new Error("Only clips awaiting review can be rejected.");
    await setClipStatus(db, id, "pending_review", {
      tracking_status: "not_tracking", reviewed_by: user.id, reviewed_at: now, review_note: cleanNote,
    });
    await logAdminActionInternal({
      actor: PANEL_ACTOR,
      action: "clip.reject",
      targetType: "clip",
      targetId: id,
      summary: `Rejected clip for “${(clip as any).campaigns?.name ?? "the campaign"}”`,
      metadata: { note: cleanNote },
    });
    await notifyUser(
      (clip as any).user_id,
      "clip_rejected",
      "Clip not approved",
      cleanNote
        ? `Your clip for "${(clip as any).campaigns?.name ?? "the campaign"}" was not approved: ${cleanNote}`
        : `Your clip for "${(clip as any).campaigns?.name ?? "the campaign"}" was not approved.`
    );
  } else if (action === "flag") {
    if (cur === "flagged") throw new Error("Clip is already flagged.");
    const reason = requireFlagReason(note);
    await setClipStatus(db, id, cur, {
      tracking_status: "flagged", reviewed_by: user.id, reviewed_at: now, review_note: reason,
    });
    await logAdminActionInternal({
      actor: PANEL_ACTOR,
      action: "clip.flag",
      targetType: "clip",
      targetId: id,
      summary: `Flagged clip for “${(clip as any).campaigns?.name ?? "the campaign"}” (paused)`,
      metadata: { note: cleanNote },
    });
    await notifyUser(
      (clip as any).user_id,
      "clip_flagged",
      "Clip flagged for review",
      `Your clip for "${(clip as any).campaigns?.name ?? "the campaign"}" was flagged and isn't counted for pay while we review it. Reason: ${reason}`
    );
  } else {
    if (cur !== "flagged") throw new Error("Only flagged clips can be unflagged.");
    await setClipStatus(db, id, "flagged", {
      tracking_status: "tracking", reviewed_by: user.id, reviewed_at: now, review_note: cleanNote,
    });
    await logAdminActionInternal({
      actor: PANEL_ACTOR,
      action: "clip.unflag",
      targetType: "clip",
      targetId: id,
      summary: `Unflagged clip for “${(clip as any).campaigns?.name ?? "the campaign"}” (tracking again)`,
      metadata: { note: cleanNote },
    });
    await notifyUser(
      (clip as any).user_id,
      "clip_approved",
      "Clip back on track",
      `Your clip for "${(clip as any).campaigns?.name ?? "the campaign"}" passed review and is tracking views again.`
    );
  }
}

/** Fill in the page name of a clip in review whose author couldn't be read. */
async function setClipHandle__impl(id: string, input: string) {
  await requireAdmin();
  const handle = await fillPageName(adminDb(), id, input);
  await logAdminActionInternal({
    actor: PANEL_ACTOR,
    action: "clip.set_handle",
    targetType: "clip",
    targetId: id,
    summary: `Set the page of a clip in review to ${handle}`,
  });
  revalidatePath("/admin/clips");
}

/**
 * Bulk review: approve or reject many clips at once. Only clips still in
 * pending_review are touched; anything already handled is skipped and
 * reported. One shared note is attached to rejections (the clipper sees it).
 */
async function reviewClipsBulk__impl(
  ids: string[],
  action: "approve" | "reject",
  note?: string
): Promise<{ handled: number; skipped: number }> {
  const user = await requireAdmin();
  const cleanIds = [...new Set(ids)].filter((id) => typeof id === "string" && id.length > 0);
  if (cleanIds.length === 0) throw new Error("No clips selected.");
  if (cleanIds.length > 100) throw new Error("Select at most 100 clips at a time.");
  const db = adminDb();
  const now = new Date().toISOString();
  const cleanNote = note?.trim() || null;
  const next = action === "approve" ? "tracking" : "not_tracking";
  const { data: clips, error: readError } = await db
    .from("clips")
    .select("id, user_id, platform, account_handle, tracking_status, campaigns(name)")
    .in("id", cleanIds)
    .eq("tracking_status", "pending_review");
  if (readError) throw new Error(readError.message);
  const eligible = (clips ?? []) as any[];
  const skipped = cleanIds.length - eligible.length;
  if (eligible.length === 0) return { handled: 0, skipped };
  if (action === "approve") {
    const blocks = (await Promise.all(eligible.map((c) => approvalBlock(db, c)))).filter(Boolean);
    if (blocks.length > 0) {
      throw new Error(`None were approved: ${blocks.length} of the selected clips can't be approved yet. ${blocks[0]}`);
    }
  }
  // Matches on the status we read, so a clip flagged or handled in the
  // meantime is left alone, and only the rows that moved are counted and told.
  const { data: moved, error } = await db
    .from("clips")
    .update({ tracking_status: next, reviewed_by: user.id, reviewed_at: now, review_note: cleanNote })
    .in("id", eligible.map((c) => c.id))
    .eq("tracking_status", "pending_review")
    .select("id");
  // The update is one statement, so a taken post means nothing was approved.
  if (isPostTaken(error)) {
    throw new Error(
      "One of the selected clips is a post already counted on another clip, so none were approved. Approve them one at a time to find it."
    );
  }
  if (error) throw new Error(error.message);
  const movedIds = new Set((moved ?? []).map((r: any) => r.id as string));
  const done = eligible.filter((c) => movedIds.has(c.id));
  const skippedTotal = cleanIds.length - done.length;
  if (done.length === 0) return { handled: 0, skipped: skippedTotal };
  // One audit row per bulk run (not per clip — keeps the log readable).
  await logAdminActionInternal({
    actor: PANEL_ACTOR,
    action: action === "approve" ? "clip.bulk_approve" : "clip.bulk_reject",
    targetType: "clip",
    targetId: done.map((c) => c.id).join(","),
    summary: `${action === "approve" ? "Approved" : "Rejected"} ${done.length} clips in bulk${skippedTotal > 0 ? ` (${skippedTotal} already handled, skipped)` : ""}`,
    metadata: { count: done.length, skipped: skippedTotal, note: cleanNote },
  });
  // Notify each affected clipper.
  await Promise.all(
    done.map((c) =>
      notifyUser(
        c.user_id,
        action === "approve" ? "clip_approved" : "clip_rejected",
        action === "approve" ? "Clip approved" : "Clip not approved",
        action === "approve"
          ? `Your clip for “${c.campaigns?.name ?? "the campaign"}” was approved and is now tracking views.`
          : cleanNote
            ? `Your clip for “${c.campaigns?.name ?? "the campaign"}” was not approved: ${cleanNote}`
            : `Your clip for “${c.campaigns?.name ?? "the campaign"}” was not approved.`
      )
    )
  );
  revalidatePath("/admin/clips");
  revalidatePath("/admin");
  revalidatePath("/dashboard", "layout");
  return { handled: done.length, skipped: skippedTotal };
}

// ── Clippers ─────────────────────────────────────────────────

export interface AdminClipper {
  id: string;
  displayName: string;
  email: string;
  status: string;
  joinedAt: string;
  clipCount: number;
  verifiedAccounts: number;
  totalEarned: number;
  pendingPayout: number;
}

export async function getAdminClippers(): Promise<AdminClipper[]> {
  await requireAdmin();
  const db = adminDb();
  // One query: the database counts each clipper's clips and verified accounts.
  const { data: profiles, error } = await db
    .from("profiles")
    .select(
      "id, display_name, email, status, created_at, clips!clips_user_id_fkey(count), social_accounts(count), payouts(estimated_amount, final_amount, status)"
    )
    .eq("role", "clipper")
    .eq("social_accounts.verified", true)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  const total = (payouts: any[]) => payouts.reduce((sum, r) => sum + Number(r.final_amount ?? r.estimated_amount ?? 0), 0);
  return (profiles ?? []).map((p: any) => ({
    id: p.id,
    displayName: p.display_name ?? "—",
    email: p.email ?? "",
    status: p.status ?? "active",
    joinedAt: (p.created_at ?? "").slice(0, 10),
    clipCount: p.clips[0]?.count ?? 0,
    verifiedAccounts: p.social_accounts[0]?.count ?? 0,
    totalEarned: total(p.payouts),
    pendingPayout: total(p.payouts.filter((r: any) => r.status === "pending")),
  }));
}

export interface AdminClipperDetail {
  id: string;
  displayName: string;
  email: string;
  status: string;
  bio: string | null;
  joinedAt: string;
  accounts: { id: string; platform: string; handle: string; verified: boolean; followerCount: number }[];
  clips: AdminClip[];
  payouts: { id: string; campaignName: string; amount: number; status: string; totalViews: number; createdAt: string }[];
  totalEarned: number;
}

export async function getAdminClipperDetail(id: string): Promise<AdminClipperDetail | null> {
  await requireAdmin();
  const db = adminDb();
  const { data: profile } = await db
    .from("profiles")
    .select("id, display_name, email, status, bio, created_at")
    .eq("id", id)
    .single();
  if (!profile) return null;
  const [accounts, clips, payouts] = await Promise.all([
    db.from("social_accounts").select("id, platform, handle, verified, follower_count").eq("user_id", id),
    db
      .from("clips")
      .select("id, post_url, platform, account_handle, media_verified, tracking_status, submitted_at, posted_at, review_note, campaign_id, campaigns!inner(name)")
      .eq("user_id", id)
      .order("submitted_at", { ascending: false }),
    db
      .from("payouts")
      .select("id, estimated_amount, final_amount, status, total_views, created_at, payout_cycles!inner(campaigns!inner(name))")
      .eq("user_id", id)
      .order("created_at", { ascending: false }),
  ]);
  const views = await latestViewsByClip((clips.data ?? []).map((r: any) => r.id));
  const totalEarned = ((payouts.data ?? []) as any[]).reduce(
    (s, p) => s + Number(p.final_amount ?? p.estimated_amount ?? 0),
    0
  );
  return {
    id: (profile as any).id,
    displayName: (profile as any).display_name ?? "—",
    email: (profile as any).email ?? "",
    status: (profile as any).status ?? "active",
    bio: (profile as any).bio ?? null,
    joinedAt: ((profile as any).created_at ?? "").slice(0, 10),
    accounts: ((accounts.data ?? []) as any[]).map((a) => ({
      id: a.id,
      platform: a.platform,
      handle: a.handle,
      verified: !!a.verified,
      followerCount: a.follower_count ?? 0,
    })),
    clips: ((clips.data ?? []) as any[]).map((r) => ({
      id: r.id,
      postUrl: r.post_url,
      platform: r.platform,
      handle: r.account_handle ?? "",
      ownerVerified: r.media_verified === true,
      status: r.tracking_status,
      submittedAt: (r.submitted_at ?? "").slice(0, 16).replace("T", " "),
      postedAt: r.posted_at ?? null,
      reviewNote: r.review_note ?? null,
      clipperId: id,
      clipperName: (profile as any).display_name ?? "—",
      clipperEmail: (profile as any).email ?? "",
      campaignId: r.campaign_id,
      campaignName: r.campaigns?.name ?? "—",
      views: views[r.id] ?? 0,
    })),
    payouts: ((payouts.data ?? []) as any[]).map((p) => ({
      id: p.id,
      campaignName: p.payout_cycles?.campaigns?.name ?? "—",
      amount: Number(p.final_amount ?? p.estimated_amount ?? 0),
      status: p.status,
      totalViews: p.total_views ?? 0,
      createdAt: (p.created_at ?? "").slice(0, 10),
    })),
    totalEarned,
  };
}

/** Suspend or reactivate a clipper. Suspended clippers cannot upload new
 *  clips; already-approved clips keep tracking until individually flagged. */
async function setClipperStatus__impl(id: string, status: "active" | "suspended") {
  await requireAdmin();
  const db = adminDb();
  const { data: profile } = await db.from("profiles").select("display_name").eq("id", id).single();
  const { error } = await db.from("profiles").update({ status }).eq("id", id).eq("role", "clipper");
  if (error) throw new Error(error.message);
  await logAdminActionInternal({
    actor: PANEL_ACTOR,
    action: status === "suspended" ? "clipper.suspend" : "clipper.reactivate",
    targetType: "clipper",
    targetId: id,
    summary: `${status === "suspended" ? "Suspended" : "Reactivated"} clipper ${(profile as any)?.display_name ?? id}`,
  });
  await notifyUser(
    id,
    status === "suspended" ? "account_suspended" : "account_reactivated",
    status === "suspended" ? "Your account is suspended" : "Your account is active again",
    status === "suspended"
      ? "Your Wondeed account has been suspended. You cannot upload new clips while suspended. Contact support if you think this is a mistake."
      : "Your Wondeed account has been reactivated. You can upload clips again."
  );
  revalidatePath("/admin/clippers");
  revalidatePath("/admin");
  revalidatePath("/dashboard", "layout");
}

// ── Brands ───────────────────────────────────────────────────

export interface AdminBrand {
  id: string;
  name: string;
  contactEmail: string;
  ownerName: string;
  ownerEmail: string;
  status: string;
  campaignCount: number;
  liveCampaigns: number;
  totalTopups: number;
  createdAt: string;
}

export async function getAdminBrands(): Promise<AdminBrand[]> {
  await requireAdmin();
  const db = adminDb();
  const { data: brands, error } = await db
    .from("brands")
    .select("id, name, contact_email, owner_id, status, created_at, profiles!inner(display_name, email)")
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  const ids = (brands ?? []).map((b: any) => b.id);
  const [campaigns, topups] = await Promise.all([
    db.from("campaigns").select("brand_id, status").in("brand_id", ids),
    db.from("brand_topups").select("brand_id, amount").in("brand_id", ids),
  ]);
  const campCount: Record<string, number> = {};
  const liveCount: Record<string, number> = {};
  for (const c of (campaigns.data ?? []) as any[]) {
    campCount[c.brand_id] = (campCount[c.brand_id] ?? 0) + 1;
    if (c.status === "active") liveCount[c.brand_id] = (liveCount[c.brand_id] ?? 0) + 1;
  }
  const topupSum: Record<string, number> = {};
  for (const t of (topups.data ?? []) as any[]) topupSum[t.brand_id] = (topupSum[t.brand_id] ?? 0) + Number(t.amount ?? 0);
  return (brands ?? []).map((b: any) => ({
    id: b.id,
    name: b.name,
    contactEmail: b.contact_email ?? "",
    ownerName: b.profiles?.display_name ?? "—",
    ownerEmail: b.profiles?.email ?? "",
    status: b.status ?? "active",
    campaignCount: campCount[b.id] ?? 0,
    liveCampaigns: liveCount[b.id] ?? 0,
    totalTopups: topupSum[b.id] ?? 0,
    createdAt: (b.created_at ?? "").slice(0, 10),
  }));
}

/** Suspend or reactivate a brand. Suspending also pauses its live campaigns
 *  so no new clips come in; reactivating leaves campaigns paused for the
 *  admin to re-activate individually. */
async function setBrandStatus__impl(id: string, status: "active" | "suspended", reason?: string) {
  await requireAdmin();
  const db = adminDb();
  const { data: brand } = await db.from("brands").select("id, owner_id, name").eq("id", id).single();
  if (!brand) throw new Error("Brand not found.");
  // Pause first: if this fails nothing was suspended, and the admin retries.
  // The other order could leave a suspended brand with campaigns still earning.
  if (status === "suspended") {
    const { error: pauseError } = await db
      .from("campaigns")
      .update({ status: "paused" })
      .eq("brand_id", id)
      .eq("status", "active");
    if (pauseError) throw new Error(`Could not pause the brand's campaigns, so it was not suspended: ${pauseError.message}`);
  }
  const { error } = await db
    .from("brands")
    .update({ status, suspended_reason: status === "suspended" ? reason?.trim() || null : null })
    .eq("id", id);
  if (error) throw new Error(error.message);
  await logAdminActionInternal({
    actor: PANEL_ACTOR,
    action: status === "suspended" ? "brand.suspend" : "brand.reactivate",
    targetType: "brand",
    targetId: id,
    summary: `${status === "suspended" ? "Suspended" : "Reactivated"} brand “${(brand as any).name ?? id}”`,
    metadata: { reason: status === "suspended" ? reason?.trim() || null : null },
  });
  await notifyUser(
    (brand as any).owner_id,
    status === "suspended" ? "brand_suspended" : "brand_reactivated",
    status === "suspended" ? `Brand suspended: ${(brand as any).name}` : `Brand active again: ${(brand as any).name}`,
    status === "suspended"
      ? `Your brand was suspended${reason?.trim() ? `: ${reason.trim()}` : "."} Its live campaigns are paused. Contact support to appeal.`
      : "Your brand is active again. Your campaigns stay paused — ask an admin to re-activate them."
  );
  revalidatePath("/admin/brands");
  revalidatePath("/admin");
  revalidatePath("/brand", "layout");
}

// ── Users ────────────────────────────────────────────────────

export interface AdminUser {
  id: string;
  displayName: string;
  email: string;
  role: string;
  status: string;
  joinedAt: string;
}

export async function getAdminUsers(): Promise<AdminUser[]> {
  await requireAdmin();
  const db = adminDb();
  const { data, error } = await db
    .from("profiles")
    .select("id, display_name, email, role, status, created_at")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({
    id: r.id,
    displayName: r.display_name ?? "—",
    email: r.email ?? "",
    role: r.role ?? "clipper",
    status: r.status ?? "active",
    joinedAt: (r.created_at ?? "").slice(0, 10),
  }));
}

/** Change a user's role. Admins cannot change their own role (lockout guard). */
async function updateUserRole__impl(id: string, role: string) {
  const user = await requireAdmin();
  if (!["clipper", "brand"].includes(role)) throw new Error("Invalid role.");
  if (id === user.id) throw new Error("You cannot change your own role.");
  const db = adminDb();
  const { data: profile } = await db.from("profiles").select("display_name, role").eq("id", id).single();
  const { error } = await db.from("profiles").update({ role }).eq("id", id);
  if (error) throw new Error(error.message);
  await logAdminActionInternal({
    actor: PANEL_ACTOR,
    action: "user.role_change",
    targetType: "user",
    targetId: id,
    summary: `Changed ${(profile as any)?.display_name ?? id} role: ${(profile as any)?.role ?? "?"} → ${role}`,
    metadata: { from: (profile as any)?.role ?? null, to: role },
  });
  revalidatePath("/admin/users");
  revalidatePath("/admin");
}

// ── Campaigns (full list) ───────────────────────────────────

export interface AdminCampaign {
  id: string;
  slug: string;
  name: string;
  type: string;
  category: string;
  status: string;
  ratePer100k: number;
  platformTakeRate: number | null;
  budgetCap: number | null;
  platforms: string[];
  brandId: string | null;
  brandName: string;
  /** Brand wallet balance; approval needs it above $0. */
  brandBalance: number | null;
  /** Views, clippers and what it owes; null when the numbers could not be read. */
  stats: CampaignAdminStats | null;
  createdAt: string;
}

export async function getAdminCampaigns(statusFilter?: string): Promise<AdminCampaign[]> {
  await requireAdmin();
  const db = adminDb();
  let q = db
    .from("campaigns")
    .select(
      "id, slug, name, type, category, status, rate_per_100k, platform_take_rate, budget_cap, platforms, created_at, brand_id, brands(name)"
    )
    .order("created_at", { ascending: false })
    .limit(500);
  if (statusFilter && statusFilter !== "all") q = q.eq("status", statusFilter);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as any[];
  const ids = rows.map((r) => r.id);
  const brandIds = [...new Set(rows.map((r) => r.brand_id).filter(Boolean))] as string[];
  // Both are informational here (approveCampaign re-checks the balance), so
  // a failure shows dashes instead of taking the whole list down, and is logged.
  const [stats, ledgers] = await Promise.all([
    campaignStatsRows(db, ids).catch((e) => {
      console.error("[admin] campaign stats failed:", e instanceof Error ? e.message : e);
      return null;
    }),
    getBrandLedgers(db, brandIds).catch((e) => {
      console.error("[admin] brand balances failed:", e instanceof Error ? e.message : e);
      return null;
    }),
  ]);
  return rows.map((r: any) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    type: r.type,
    category: r.category,
    status: r.status,
    ratePer100k: Number(r.rate_per_100k ?? 0),
    platformTakeRate: r.platform_take_rate != null ? Number(r.platform_take_rate) : null,
    budgetCap: r.budget_cap != null ? Number(r.budget_cap) : null,
    platforms: r.platforms ?? [],
    brandId: r.brand_id ?? null,
    brandName: r.brands?.name || "—",
    brandBalance: r.brand_id && ledgers?.[r.brand_id] ? ledgers[r.brand_id].balance : null,
    stats: stats ? toCampaignStats(stats.get(r.id), r.platform_take_rate) : null,
    createdAt: (r.created_at ?? "").slice(0, 10),
  }));
}

export interface AdminCampaignDetail {
  campaign: Campaign;
  bounties: Bounty[];
  brandName: string;
  /** Views, clippers and what it owes; null when the numbers could not be read. */
  stats: CampaignAdminStats | null;
  /** When the daily scan last refreshed the unrequested part of `stats.clipperPayout`. */
  unpaidAsOf: string | null;
  /** Brand wallet (top-ups minus payouts). Approval needs balance > 0. */
  brandBalance: number | null;
}

/** Full campaign record for the admin detail view. Service-role read, so
 *  every status (including pending briefs) is visible to the admin.
 *  Row mapping is inline to keep this server-action module self-contained
 *  (it must not depend on the session-scoped data layer in lib/db.ts).
 *  Keep the shape in sync with toCampaign/toBounty in lib/db.ts. */
export async function getAdminCampaignDetail(slug: string): Promise<AdminCampaignDetail | null> {
  await requireAdmin();
  const db = adminDb();
  const { data, error } = await db.from("campaigns").select("*").eq("slug", slug).single();
  if (error || !data) return null;
  const r: any = data;
  const campaign: Campaign = {
    id: r.id, slug: r.slug, name: r.name, iconUrl: r.icon_url ?? "",
    coverUrl: r.cover_url ?? null,
    status: r.status, type: r.type, category: r.category,
    platforms: r.platforms, payoutMethods: payoutMethodsOf(r),
    ratePer100k: Number(r.rate_per_100k),
    platformRates: r.platform_rates ?? undefined,
    platformTakeRate: r.platform_take_rate != null ? Number(r.platform_take_rate) : null,
    minViewsPerPost: r.min_views_per_post, minViewsTotal: r.min_views_total,
    daysLeft: r.days_left, startDate: r.start_date,
    budgetCap: r.budget_cap ?? undefined, durationMode: r.duration_mode,
    payoutMode: r.payout_mode, potValue: r.pot_value ?? undefined,
    bountyPot: r.bounty_pot ?? undefined, accountLimit: r.account_limit ?? undefined,
    rules: r.rules, isJoined: false,
    brandId: r.brand_id ?? undefined,
    eligibilityType: (r.eligibility_type as EligibilityType) ?? "open",
    minFollowers: r.min_followers ?? undefined,
    minAvgViews: r.min_avg_views ?? undefined,
    promoFormats: r.promo_formats ?? ["video"],
    aspectRatios: r.aspect_ratios ?? ["9:16"],
    minDurationSec: r.min_duration_sec ?? null,
    maxDurationSec: r.max_duration_sec ?? null,
    requiredHashtags: r.required_hashtags ?? [],
    requiredTags: r.required_tags ?? [],
    sourceMaterialUrl: r.source_material_url ?? null,
    resourceLinks: parseResourceLinks(r.resource_links),
    minClipsExpected: r.min_clips_expected ?? 1,
    requiresPreapproval: r.requires_preapproval ?? false,
  };
  const [bountyRes, brandRes, stats, ledger, unpaidRes] = await Promise.all([
    db.from("bounties").select("*").eq("campaign_id", campaign.id).order("rate_per_100k", { ascending: false }),
    campaign.brandId ? db.from("brands").select("name").eq("id", campaign.brandId).maybeSingle() : null,
    campaignStatsRows(db, [campaign.id]).catch((e) => {
      console.error("[admin] campaign stats failed:", e instanceof Error ? e.message : e);
      return null;
    }),
    // Informational here; approveCampaign re-checks the balance.
    campaign.brandId ? getBrandBalance(db, campaign.brandId).catch(() => null) : null,
    db.from("campaign_unpaid").select("updated_at").eq("campaign_id", campaign.id).maybeSingle(),
  ]);
  const brandName = ((brandRes?.data as any)?.name as string | undefined) ?? "—";
  return {
    campaign,
    brandBalance: ledger?.balance ?? null,
    bounties: (bountyRes.data ?? []).map((row: any): Bounty => ({
      id: row.id, campaignId: row.campaign_id, name: row.name,
      ratePer100k: Number(row.rate_per_100k), requirements: row.requirements,
      isActive: row.is_active, clipCount: row.clip_count ?? 0,
      totalViews: row.total_views ?? 0, budgetCap: row.budget_cap ?? undefined,
      budgetUsedPct: Number(row.budget_used_pct ?? 0),
    })),
    brandName,
    stats: stats ? toCampaignStats(stats.get(campaign.id), campaign.platformTakeRate) : null,
    unpaidAsOf: ((unpaidRes.data as any)?.updated_at as string | undefined) ?? null,
  };
}

/** Change the pay rate on a live/paused/pending campaign (Wondeed's CPM editor). */
async function updateCampaignRate__impl(id: string, ratePer100k: number) {
  await requireAdmin();
  const rate = Number(ratePer100k);
  if (!(rate >= 0)) throw new Error("Rate must be zero or positive.");
  const db = adminDb();
  const { data: camp } = await db.from("campaigns").select("name, rate_per_100k").eq("id", id).single();
  const { error } = await db
    .from("campaigns")
    .update({ rate_per_100k: rate })
    .eq("id", id)
    .in("status", ["active", "paused", "pending"]);
  if (error) throw new Error(error.message);
  await logAdminActionInternal({
    actor: PANEL_ACTOR,
    action: "campaign.rate_change",
    targetType: "campaign",
    targetId: id,
    summary: `Changed rate on “${(camp as any)?.name ?? id}”: $${Number((camp as any)?.rate_per_100k ?? 0)} → $${rate} / 100k`,
    metadata: { from: Number((camp as any)?.rate_per_100k ?? 0), to: rate },
  });
  revalidatePath("/admin/campaigns");
  revalidatePath("/admin");
  revalidatePath("/brand", "layout");
}

/** Change the platform take on a campaign (per-client negotiated cut, 0-1). */
async function updateCampaignTakeRate__impl(id: string, takeRate: number) {
  await requireAdmin();
  const take = Number(takeRate);
  if (!(take >= 0 && take < 1)) throw new Error("Take must be between 0% and 99%.");
  const db = adminDb();
  const { data: camp } = await db.from("campaigns").select("name, platform_take_rate").eq("id", id).single();
  const { error } = await db
    .from("campaigns")
    .update({ platform_take_rate: take })
    .eq("id", id)
    .in("status", ["active", "paused", "pending"]);
  if (error) throw new Error(error.message);
  await logAdminActionInternal({
    actor: PANEL_ACTOR,
    action: "campaign.take_change",
    targetType: "campaign",
    targetId: id,
    summary: `Changed platform take on “${(camp as any)?.name ?? id}”: ${Math.round(Number((camp as any)?.platform_take_rate ?? 0.2) * 100)}% → ${Math.round(take * 100)}%`,
    metadata: { from: Number((camp as any)?.platform_take_rate ?? 0.2), to: take },
  });
  revalidatePath("/admin/campaigns");
  revalidatePath("/admin");
  revalidatePath("/brand", "layout");
}

// ── Support ──────────────────────────────────────────────────

/** Support requests for triage, newest first; null when they couldn't be read,
 *  so a failure never looks like an empty inbox. */
export async function getAdminFeedback(statusFilter?: string): Promise<AdminFeedbackItem[] | null> {
  await requireAdmin();
  const db = adminDb();
  let q = db
    .from("platform_feedback")
    .select("id, user_id, role, category, message, rating, page, status, admin_note, created_at")
    .order("created_at", { ascending: false })
    .limit(300);
  if (statusFilter && statusFilter !== "all") q = q.eq("status", statusFilter);
  const { data, error } = await q;
  if (error) {
    console.error("[support] requests failed:", error.message);
    return null;
  }
  const rows = (data ?? []) as any[];
  const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
  const people: Record<string, { name: string; email: string }> = {};
  if (userIds.length > 0) {
    const { data: profiles, error: peopleError } = await db.from("profiles").select("id, display_name, email").in("id", userIds);
    if (peopleError) {
      console.error("[support] senders failed:", peopleError.message);
      return null;
    }
    for (const p of (profiles ?? []) as any[]) people[p.id] = { name: p.display_name ?? "—", email: p.email ?? "" };
  }
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id ?? null,
    userName: (r.user_id && people[r.user_id]?.name) || "Deleted user",
    userEmail: (r.user_id && people[r.user_id]?.email) || "",
    role: r.role ?? "clipper",
    category: r.category,
    message: r.message,
    rating: r.rating ?? null,
    page: r.page ?? null,
    status: r.status,
    adminNote: r.admin_note ?? null,
    createdAt: (r.created_at ?? "").slice(0, 16).replace("T", " "),
  }));
}

/** Move or answer a support request. The rules are in planUpdate (lib/feedback.ts). */
async function updateFeedback__impl(id: string, status: FeedbackStatus, note?: string) {
  await requireAdmin();
  if (!["new", "planned", "done", "closed"].includes(status)) throw new Error("Invalid status.");
  const db = adminDb();
  const { data: row, error: readError } = await db
    .from("platform_feedback")
    .select("id, user_id, message, status, category")
    .eq("id", id)
    .maybeSingle();
  if (readError) throw new Error(readError.message);
  if (!row) throw new Error("Support request not found.");
  const { patch, notice } = planUpdate(row as any, status, note);
  const label = statusLabel(status, (row as any).category);
  const { error } = await db
    .from("platform_feedback")
    .update({ ...patch, reviewed_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(error.message);
  const snippet = String((row as any).message ?? "").slice(0, 80);
  await logAdminActionInternal({
    actor: PANEL_ACTOR,
    action: "feedback.status",
    targetType: "feedback",
    targetId: id,
    summary: `${status === (row as any).status ? "Replied to" : "Updated"} support request “${snippet}${snippet.length >= 80 ? "…" : ""}” (${label})`,
    metadata: { from: (row as any).status, to: status, note: patch.admin_note ?? null },
  });
  revalidatePath("/admin/support");
  revalidatePath("/dashboard/support");
  revalidatePath("/brand/support");
  if (!notice || !(row as any).user_id) return;
  const told = await insertNotificationInternal(
    (row as any).user_id,
    "feedback_update",
    notice,
    patch.admin_note ?? `“${snippet}${snippet.length >= 80 ? "…" : ""}” is now ${label.toLowerCase()}. Open Support to see it.`
  );
  if (!told) throw new Error("Saved, but the notification couldn't be sent. They'll see it on their Support page.");
}

// ── Client-facing wrappers ──────────────────────────────────
// Failures come back as data (see lib/action-result.ts) so the real
// message survives production builds. Callers: `await call(action(...))`.

export async function approveAccount(...args: Parameters<typeof approveAccount__impl>) {
  return attempt(() => approveAccount__impl(...args));
}

export async function rejectAccount(...args: Parameters<typeof rejectAccount__impl>) {
  return attempt(() => rejectAccount__impl(...args));
}

/** Cancels the whole request this payout belongs to (migration 033). */
async function rejectPayoutRequest__impl(payoutId: string) {
  await requireAdmin();
  const db = adminDb();
  const { data: row, error: readError } = await db
    .from("payouts")
    .select("user_id, status")
    .eq("id", payoutId)
    .maybeSingle();
  if (readError) throw new Error(readError.message);
  if (!row || (row as any).status !== "pending") {
    throw new Error("This request is no longer waiting. Refresh the page.");
  }
  const userId = (row as any).user_id as string;
  const { data: removed, error } = await db.rpc("reject_payout_request", { p_user: userId });
  if (error) throw new Error(error.message);
  // Marked paid in the meantime: nothing was handed back, so say so.
  if (!removed) throw new Error("This request is no longer waiting. Refresh the page.");
  await logAdminActionInternal({
    actor: PANEL_ACTOR,
    action: "payout.reject",
    targetType: "payout",
    targetId: payoutId,
    summary: `Rejected a payout request (${removed} payout row(s))`,
    metadata: { userId, removed },
  });
  await notifyUser(
    userId,
    "payout_rejected",
    "Payout request not approved",
    "Your payout request was not approved. Views on clips that aren't flagged are back on your balance; contact the team if you have questions."
  );
  revalidatePath("/admin/payouts");
}

export async function rejectPayoutRequest(...args: Parameters<typeof rejectPayoutRequest__impl>) {
  return attempt(() => rejectPayoutRequest__impl(...args));
}

export async function markPayoutPaid(...args: Parameters<typeof markPayoutPaid__impl>) {
  return attempt(() => markPayoutPaid__impl(...args));
}

export async function approveCampaign(...args: Parameters<typeof approveCampaign__impl>) {
  return attempt(() => approveCampaign__impl(...args));
}

export async function rejectCampaign(...args: Parameters<typeof rejectCampaign__impl>) {
  return attempt(() => rejectCampaign__impl(...args));
}

export async function recordTopup(...args: Parameters<typeof recordTopup__impl>) {
  return attempt(() => recordTopup__impl(...args));
}

export async function approveBrandRequest(...args: Parameters<typeof approveBrandRequest__impl>) {
  return attempt(() => approveBrandRequest__impl(...args));
}

export async function rejectBrandRequest(...args: Parameters<typeof rejectBrandRequest__impl>) {
  return attempt(() => rejectBrandRequest__impl(...args));
}

export async function reviewClip(...args: Parameters<typeof reviewClip__impl>) {
  return attempt(() => reviewClip__impl(...args));
}

export async function setClipHandle(...args: Parameters<typeof setClipHandle__impl>) {
  return attempt(() => setClipHandle__impl(...args));
}

export async function reviewClipsBulk(...args: Parameters<typeof reviewClipsBulk__impl>) {
  return attempt(() => reviewClipsBulk__impl(...args));
}

export async function setClipperStatus(...args: Parameters<typeof setClipperStatus__impl>) {
  return attempt(() => setClipperStatus__impl(...args));
}

export async function setBrandStatus(...args: Parameters<typeof setBrandStatus__impl>) {
  return attempt(() => setBrandStatus__impl(...args));
}

export async function updateUserRole(...args: Parameters<typeof updateUserRole__impl>) {
  return attempt(() => updateUserRole__impl(...args));
}

export async function updateCampaignRate(...args: Parameters<typeof updateCampaignRate__impl>) {
  return attempt(() => updateCampaignRate__impl(...args));
}

export async function updateCampaignTakeRate(...args: Parameters<typeof updateCampaignTakeRate__impl>) {
  return attempt(() => updateCampaignTakeRate__impl(...args));
}

export async function updateFeedback(...args: Parameters<typeof updateFeedback__impl>) {
  return attempt(() => updateFeedback__impl(...args));
}
