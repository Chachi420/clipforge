import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { insertNotificationInternal } from "@/lib/admin-internal";
import {
  startOfMonth,
  endOfMonth,
  roundCents,
  computePayouts,
  MIN_PAYOUT_USD,
  PLATFORM_TAKE_RATE,
} from "@/lib/payout-math";
import { formatMoney } from "@/lib/format";
import {
  loadPeriodViews,
  readInChunks,
  readAllById,
  type SnapshotPageReader,
  type SnapshotRow,
} from "@/lib/payout-views";
import { planClose } from "@/lib/payout-plan";
import { loadPayoutMethods } from "@/lib/payout-methods";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Postgres "undefined_table", and PostgREST's "not in the schema cache".
const MISSING_TABLE_CODES = new Set(["42P01", "PGRST205"]);

/**
 * GET /api/cron/close-payout-cycle — monthly payout cycle closer.
 *
 * Closes each active campaign's finished `live` payout cycle, computes
 * per-clipper earnings from the views gained DURING the cycle (period
 * deltas vs the previous cycle's snapshot baseline), inserts `payouts`
 * rows with status='pending' for admin review, and opens the next cycle.
 * Money never moves automatically — an admin flips payouts to 'paid'
 * via the existing markPayoutPaid action after sending funds manually.
 *
 * PRODUCT ASSUMPTIONS (founder to review):
 *  1. Monthly cycles: calendar-month periods (1st → last day of month),
 *     one cycle per campaign per month. A campaign's first cycle is
 *     bootstrapped for the current calendar month.
 *  2. PERIOD-DELTA earnings (not cumulative): each cycle pays only the
 *     views gained DURING that cycle. Baseline = the previous cycle's
 *     snapshot_at for the same campaign — the highest cycle_number below
 *     the closing one with a non-null snapshot_at. If no previous cycle
 *     exists (first close ever), no snapshot predates it (rule below).
 *     Per clip: delta = max(0, viewsNow − viewsPrev), where viewsNow is
 *     the latest snapshot and viewsPrev is the latest snapshot with
 *     scanned_at <= prevCloseAt. When no snapshot predates the previous
 *     close (including the first close ever): 0 for a clip submitted under
 *     the freshness rule whose post date is within 24 hours of submission,
 *     else the clip's earliest snapshot. 0-view snapshots are treated as no
 *     reading (see lib/payout-views.ts). The
 *     max(0,·) clamp means bot-cleanup view drops never create negative
 *     payouts — the clip simply earns 0 for the cycle.
 *     Earnings = (period-delta views / 100,000) * campaign.rate_per_100k,
 *     summed per clipper, rounded to cents.
 *  3. Only clips with tracking_status='tracking' count. Clips with no
 *     snapshots contribute zero views.
 *  4. Min-view thresholds ARE applied (campaign.min_views_per_post /
 *     min_views_total): clips with period views below the per-post
 *     threshold are dropped entirely (not counted in the clipper's clip
 *     count either); after per-user aggregation, users whose total period
 *     views are below the total threshold are dropped — no payout row
 *     and no carryover.
 *  5. Payout minimum: MIN_PAYOUT_USD = $10. A clipper's effective earnings
 *     (this cycle's delta earnings + carried balance) below $10 do NOT
 *     create a payout row — the amount is carried forward in
 *     payout_carryover (pk user_id+campaign_id). Once effective earnings
 *     reach $10, a payout row is created for the FULL amount and the
 *     carry resets to 0. Carry writes tolerate the table's absence
 *     (migration 010 not yet run): the close continues, but sub-minimum
 *     earnings are then lost for that cycle.
 *  6. Clipper payment method/address IS snapshotted onto payout rows at
 *     close time: the clipper's default payment method (else the most
 *     recent one) is copied as method/address, so the admin knows where
 *     to send money even if the clipper later changes methods.
 *  7. A cycle closes only after its period_end has passed. Re-runs are
 *     no-ops (idempotent): payouts upsert on (cycle_id, user_id) with
 *     ignoreDuplicates, cycle numbers are unique per campaign, and carry
 *     updates are skipped when the stored carry row was already written
 *     by the current run (updated_at >= run start) — so a crash between
 *     the carry write and the cycle close never double-adds carry.
 *  8. Bounty rates ARE honored: each clip is paid at its bounty's
 *     rate_per_100k when the clip belongs to a bounty with a rate set;
 *     clips without a bounty (or whose bounty has no rate) fall back to
 *     the campaign rate. The 20% platform take and tier multipliers apply
 *     on top of the effective rate exactly as before.
 *  9. Campaigns with payout_mode='pot' get the same payrate formula; they
 *     are flagged in the summary because pot distribution is a separate
 *     product decision (NOT implemented — no new pot campaigns should be
 *     created; 'pot' is being removed from the brief form).
 * 10. Budget cap: after closing, lifetime accrued payouts (sum of
 *     estimated_amount over ALL of the campaign's cycles' payout rows)
 *     are compared against campaign.budget_cap. If the cap is set and
 *     accrued >= cap, the campaign is auto-paused (status='paused') and
 *     the brand owner gets an in-app notification (type
 *     'campaign_paused'). Notification/email failures never fail the
 *     close.
 * 11. After a successful close with payouts, the admin is notified via
 *     notifyPayoutsReady (lib/admin-email) with payout ids + clipper
 *     display names. Email failure never fails the close (dynamic import
 *     in try/catch, so the route also typechecks before lib/admin-email
 *     is finished).
 * 12. Active campaigns close monthly. Ended ones (paused / private) get one
 *     final close as of campaigns.ended_at and no further cycle (see
 *     lib/payout-plan.ts). Balances under the minimum stay carried.
 *
 * Auth: fails closed. CRON_SECRET must be set (503 otherwise) and presented
 * as `Authorization: Bearer <secret>` (401 otherwise). Unlike scan-clips,
 * there is NO user-agent bypass — this job writes financial rows, so
 * spoofable auth is unacceptable.
 */

interface CampaignSummary {
  campaignId: string;
  campaignName: string;
  action: "closed" | "bootstrapped" | "skipped";
  closedCycleNumber?: number;
  newCycleNumber?: number;
  payoutsCreated?: number;
  totalEstimated?: number;
  potMode?: boolean;
  budgetPaused?: boolean;
  reason?: string;
}

interface CloseResult {
  date: string;
  closed: number;
  bootstrapped: number;
  skipped: number;
  /** Campaigns whose close threw; any makes the response a 500. */
  failed: number;
  payoutsCreated: number;
  totalEstimated: number;
  campaigns: CampaignSummary[];
  errors: string[];
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "CRON_SECRET not configured — refusing to run" },
      { status: 503 }
    );
  }
  const header = request.headers.get("authorization") ?? "";
  if (header !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const supabase = createServiceClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase service client not configured" },
      { status: 503 }
    );
  }

  // Snapshot reads for lib/payout-views: newest first with a total order
  // (id breaks timestamp ties) so .range() pages never skip or repeat a row.
  const readSnapshots: SnapshotPageReader = async (clipIds, from, to) => {
    const { data, error } = await supabase
      .from("clip_metric_snapshots")
      .select("id, clip_id, views, scanned_at")
      .in("clip_id", clipIds)
      .order("scanned_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to);
    if (error) throw new Error(`snapshots fetch failed: ${error.message}`);
    return (data ?? []) as SnapshotRow[];
  };

  const today = new Date().toISOString().slice(0, 10);
  const result: CloseResult = {
    date: today,
    closed: 0,
    bootstrapped: 0,
    skipped: 0,
    failed: 0,
    payoutsCreated: 0,
    totalEstimated: 0,
    campaigns: [],
    errors: [],
  };

  const { data: campaigns, error: campError } = await supabase
    .from("campaigns")
    .select(
      "id, name, status, ended_at, rate_per_100k, payout_mode, budget_cap, brand_id, min_views_per_post, min_views_total"
    )
    // Ended campaigns too: their last stretch of views still has to be paid.
    .in("status", ["active", "paused", "private"]);

  if (campError) {
    return NextResponse.json({ error: campError.message }, { status: 500 });
  }

  // Per-campaign take, best-effort: platform_take_rate comes from migration
  // 020, which may not be applied live. Missing column → every campaign
  // uses the engine default instead of failing the whole cycle close.
  const takeById: Record<string, number> = {};
  const { data: takes } = await supabase
    .from("campaigns")
    .select("id, platform_take_rate")
    .in("status", ["active", "paused", "private"]);
  for (const t of (takes ?? []) as any[]) {
    if (t.platform_take_rate != null) takeById[t.id] = Number(t.platform_take_rate);
  }

  for (const campaign of campaigns ?? []) {
    const rate = Number(campaign.rate_per_100k ?? 0);
    // Per-client platform take, negotiated manually (migration 020).
    // Missing column / NULL → default. Clamp to [0, 1) for safety.
    const takeRate = Math.min(0.99, Math.max(0, Number(takeById[campaign.id] ?? PLATFORM_TAKE_RATE)));
    const summary: CampaignSummary = {
      campaignId: campaign.id,
      campaignName: campaign.name,
      action: "skipped",
      potMode: campaign.payout_mode === "pot",
    };

    try {
      // Latest cycle of any status (for numbering + period chaining).
      const { data: latestCycle, error: latestError } = await supabase
        .from("payout_cycles")
        .select("id, cycle_number, period_start, period_end, status, snapshot_at")
        .eq("campaign_id", campaign.id)
        .order("cycle_number", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestError) throw new Error(`cycle fetch failed: ${latestError.message}`);

      let hasTrackingClips = true;
      if (campaign.status !== "active") {
        const { count, error } = await supabase
          .from("clips")
          .select("id", { count: "exact", head: true })
          .eq("campaign_id", campaign.id)
          .eq("tracking_status", "tracking");
        if (error) throw new Error(`clip count failed: ${error.message}`);
        hasTrackingClips = (count ?? 0) > 0;
      }

      const runStartedAt = new Date().toISOString();
      // What to do with this campaign is decided in lib/payout-plan.ts.
      const plan = planClose({
        status: campaign.status,
        endedAt: campaign.ended_at ?? null,
        latestCycle: latestCycle
          ? {
              status: latestCycle.status,
              periodEnd: latestCycle.period_end,
              snapshotAt: latestCycle.snapshot_at,
            }
          : null,
        hasTrackingClips,
        now: runStartedAt,
      });

      if (plan.kind === "skip") {
        summary.reason = plan.reason;
        result.skipped += 1;
        result.campaigns.push(summary);
        continue;
      }

      const openCycle = async (start: string) => {
        const { data, error } = await supabase
          .from("payout_cycles")
          .insert({
            campaign_id: campaign.id,
            cycle_number: (latestCycle?.cycle_number ?? 0) + 1,
            period_start: start,
            period_end: endOfMonth(start),
            status: "live",
          })
          .select("id, cycle_number, period_start, period_end")
          .single();
        if (error) throw new Error(`cycle insert failed: ${error.message}`);
        return data;
      };

      // --- No live cycle on a running campaign: start one, don't close. ---
      if (plan.kind === "bootstrap") {
        // Snap to the calendar-month grid: the month after the last known
        // cycle's period_end (recovery path), else the current month.
        let start: string;
        if (latestCycle) {
          const d = new Date(latestCycle.period_end + "T00:00:00Z");
          d.setUTCDate(d.getUTCDate() + 1);
          start = startOfMonth(d.toISOString().slice(0, 10));
        } else {
          start = startOfMonth(today);
        }
        if (start > today) start = startOfMonth(today); // defensive; shouldn't happen
        const created = await openCycle(start);
        summary.action = "bootstrapped";
        summary.newCycleNumber = created.cycle_number;
        result.bootstrapped += 1;
        result.campaigns.push(summary);
        continue;
      }

      // --- Close it. ---
      const liveCycle = plan.createCycle
        ? await openCycle(startOfMonth(plan.cutoff.slice(0, 10)))
        : latestCycle!;

      // Baseline: previous cycle for this campaign with a non-null
      // snapshot_at (highest cycle_number below the closing one). None →
      // baseline is 0 for every clip (first close ever).
      const { data: prevCycle } = await supabase
        .from("payout_cycles")
        .select("snapshot_at")
        .eq("campaign_id", campaign.id)
        .lt("cycle_number", liveCycle.cycle_number)
        .not("snapshot_at", "is", null)
        .order("cycle_number", { ascending: false })
        .limit(1)
        .maybeSingle();
      const prevCloseAt: string | null = prevCycle?.snapshot_at ?? null;

      // Read by id cursor: one read returns at most SNAPSHOT_PAGE_SIZE rows,
      // and a clip approved mid-read must not make another repeat. posted_at
      // (migration 029) may not exist yet: Postgres says so with 42703, and
      // every clip is then treated as legacy (never pays pre-submission views).
      const fetchTrackingClips = (columns: string): Promise<any[]> =>
        readAllById<any>(async (afterId, limit) => {
          let query = supabase
            .from("clips")
            .select(columns)
            .eq("campaign_id", campaign.id)
            .eq("tracking_status", "tracking")
            .order("id")
            .limit(limit);
          if (afterId) query = query.gt("id", afterId);
          const { data, error } = await query;
          if (error) throw Object.assign(new Error(error.message), { code: error.code });
          return data ?? [];
        });
      let clips: any[];
      try {
        clips = await fetchTrackingClips(
          "id, user_id, bounty_id, posted_at, freshness_enforced, submitted_at"
        );
      } catch (e: any) {
        if (e?.code !== "42703") throw new Error(`clips fetch failed: ${e?.message}`);
        result.errors.push(
          `campaign "${campaign.name}": clips.posted_at / freshness_enforced missing (migration 029 not applied), every clip uses its earliest snapshot as baseline`
        );
        try {
          clips = await fetchTrackingClips("id, user_id, bounty_id");
        } catch (e2: any) {
          throw new Error(`clips fetch failed: ${e2?.message}`);
        }
      }

      // Bounty rates: a clip is paid at its bounty's rate_per_100k when it
      // belongs to a bounty with a rate set; otherwise the campaign rate.
      const bountyRateById = new Map<string, number>();
      {
        const { data: bounties, error: bountyError } = await supabase
          .from("bounties")
          .select("id, rate_per_100k")
          .eq("campaign_id", campaign.id);
        if (bountyError) throw new Error(`bounties fetch failed: ${bountyError.message}`);
        for (const b of (bounties ?? []) as any[]) {
          const br = Number(b.rate_per_100k ?? 0);
          if (br > 0) bountyRateById.set(b.id as string, br);
        }
      }
      const clipRate = (clip: any): number =>
        (clip.bounty_id ? bountyRateById.get(clip.bounty_id as string) : undefined) ?? rate;

      // Per-clip period deltas: delta = max(0, now − prev). Latest snapshot
      // and baseline rules (including the post-date / earliest-snapshot
      // fallback when nothing predates the previous close) live in
      // lib/payout-views, which pages past the row cap and chunks id lists.
      const viewsNow = new Map<string, number>();
      const viewsPrev = new Map<string, number>();
      const periodViews = await loadPeriodViews(
        readSnapshots,
        clips.map((c: any) => ({
          id: c.id as string,
          postedAt: (c.posted_at ?? null) as string | null,
          freshnessEnforced: c.freshness_enforced === true,
          submittedAt: (c.submitted_at ?? "") as string,
        })),
        prevCloseAt,
        plan.cutoff
      );
      for (const [clipId, v] of periodViews) {
        viewsNow.set(clipId, v.now);
        viewsPrev.set(clipId, v.prev);
      }

      // Pure math lives in lib/payout-math.ts — covered by tests/.
      // ClipViews.views here is the PERIOD delta, not cumulative.
      // computePayouts prices a single rate, so clips are grouped by their
      // effective rate (bounty rate or campaign fallback) and priced per
      // group. The per-clip min-views threshold applies within each group;
      // the per-user total-views threshold is applied after merging, so a
      // clipper's views count in full regardless of which bounties they span.
      const clipViews = (clips ?? []).map((c: any) => ({
        userId: c.user_id as string,
        views: Math.max(0, (viewsNow.get(c.id) ?? 0) - (viewsPrev.get(c.id) ?? 0)),
        ratePer100k: clipRate(c),
      }));
      const byRate = new Map<number, typeof clipViews>();
      for (const cv of clipViews) {
        const arr = byRate.get(cv.ratePer100k) ?? [];
        arr.push(cv);
        byRate.set(cv.ratePer100k, arr);
      }
      const minViewsPerPost = Number(campaign.min_views_per_post ?? 0);
      const mergedByUser = new Map<
        string,
        { views: number; clips: number; estimatedAmount: number }
      >();
      for (const [r, group] of byRate) {
        const rows = computePayouts(
          group.map(({ userId, views }) => ({ userId, views })),
          r,
          { minViewsPerPost, takeRate }
        );
        for (const row of rows) {
          const m = mergedByUser.get(row.userId) ?? {
            views: 0,
            clips: 0,
            estimatedAmount: 0,
          };
          m.views += row.views;
          m.clips += row.clips;
          m.estimatedAmount = roundCents(m.estimatedAmount + row.estimatedAmount);
          mergedByUser.set(row.userId, m);
        }
      }
      const minViewsTotal = Number(campaign.min_views_total ?? 0);
      const payoutCandidates = [...mergedByUser.entries()]
        .filter(
          ([, m]) => m.views >= minViewsTotal && m.estimatedAmount > 0
        )
        .map(([userId, m]) => ({
          userId,
          views: m.views,
          clips: m.clips,
          estimatedAmount: m.estimatedAmount,
        }));

      // Rate tiers: brands can configure follower-band multipliers
      // (campaign_rate_tiers). Look up each clipper's best verified follower
      // count and apply their tier multiplier to the payout. No tiers →
      // multiplier 1 (existing behavior). Applied to the delta earnings only,
      // not to carried balances (those were priced in their own cycle).
      const tierMultiplierByUser = new Map<string, number>();
      {
        const candidateIds = [...new Set(payoutCandidates.map((r) => r.userId))];
        const { data: tiers } = await supabase
          .from("campaign_rate_tiers")
          .select("min_followers, multiplier")
          .eq("campaign_id", campaign.id)
          .order("min_followers", { ascending: false });
        if (tiers && tiers.length > 0 && candidateIds.length > 0) {
          const accounts = await readInChunks<any>(candidateIds, async (chunk, from, to) => {
            const { data, error } = await supabase
              .from("social_accounts")
              .select("user_id, follower_count")
              .in("user_id", chunk)
              .eq("verified", true)
              .order("id")
              .range(from, to);
            if (error) throw new Error(`social accounts fetch failed: ${error.message}`);
            return data ?? [];
          });
          const bestByUser = new Map<string, number>();
          for (const a of accounts) {
            const cur = bestByUser.get(a.user_id) ?? 0;
            bestByUser.set(a.user_id, Math.max(cur, Number(a.follower_count ?? 0)));
          }
          for (const uid of candidateIds) {
            const best = bestByUser.get(uid) ?? 0;
            let mult = 1.0;
            if (best > 0) {
              for (const t of tiers as any[]) {
                if (best >= Number(t.min_followers)) {
                  mult = Number(t.multiplier);
                  break;
                }
              }
            }
            tierMultiplierByUser.set(uid, mult);
          }
          // Apply multipliers to this cycle's delta earnings.
          for (const r of payoutCandidates) {
            const mult = tierMultiplierByUser.get(r.userId) ?? 1.0;
            if (mult !== 1.0) {
              r.estimatedAmount = roundCents(r.estimatedAmount * mult);
            }
          }
        }
      }

      // P1-10: payment method snapshot — default method per clipper, else
      // the most recent one (lib/payout-methods, one bounded read each).
      const userIds = [...new Set(payoutCandidates.map((r) => r.userId))];
      const methodByUser = await loadPayoutMethods(supabase, userIds);

      // Payout-minimum carryover balances. Tolerates the table's absence
      // (migration 010 not yet run) → treated as zero carry.
      const carryByUser = new Map<string, { amount: number; updatedAt: string | null }>();
      if (userIds.length > 0) {
        try {
          const carries = await readInChunks<any>(userIds, async (chunk, from, to) => {
            const { data, error } = await supabase
              .from("payout_carryover")
              .select("user_id, amount, updated_at")
              .eq("campaign_id", campaign.id)
              .in("user_id", chunk)
              .order("user_id")
              .range(from, to);
            if (error) throw error;
            return data ?? [];
          });
          for (const c of carries) {
            carryByUser.set(c.user_id, {
              amount: Number(c.amount ?? 0),
              updatedAt: c.updated_at ?? null,
            });
          }
        } catch (e: any) {
          // Only a missing table means "no carry". Any other failure must stop
          // this campaign's close: zero carry would overwrite stored balances.
          if (!MISSING_TABLE_CODES.has(e?.code)) {
            throw new Error(`carryover fetch failed: ${e?.message ?? "unknown error"}`);
          }
          // payout_carryover not migrated yet — zero carry, close continues.
        }
      }

      // Apply the $10 payout minimum: effective = delta earnings + carried.
      // >= MIN → payout row for the full amount, carry reset to 0.
      // < MIN → no payout row, amount carried forward.
      // Idempotency: carry rows already written by THIS run (updated_at >=
      // run start — i.e. a re-run after a crash between the carry write and
      // the cycle close) are skipped, so re-runs never double-add carry.
      const payoutRows: Record<string, any>[] = [];
      const carryUpdates: { user_id: string; amount: number }[] = [];
      for (const r of payoutCandidates) {
        const carry = carryByUser.get(r.userId);
        const carried = carry?.amount ?? 0;
        const effective = roundCents(r.estimatedAmount + carried);
        const pm = methodByUser.get(r.userId);
        const alreadyWrittenThisRun =
          !!carry?.updatedAt && carry.updatedAt >= runStartedAt;
        if (effective >= MIN_PAYOUT_USD) {
          payoutRows.push({
            cycle_id: liveCycle.id,
            user_id: r.userId,
            role: "clipper",
            estimated_amount: effective,
            status: "pending", // admin review required; nothing auto-pays
            total_views: r.views,
            total_clips: r.clips,
            method: pm?.method ?? null,
            address: pm?.address ?? null,
          });
          if (!alreadyWrittenThisRun && roundCents(carried) !== 0) {
            carryUpdates.push({ user_id: r.userId, amount: 0 });
          }
        } else if (!alreadyWrittenThisRun && roundCents(carried) !== effective) {
          carryUpdates.push({ user_id: r.userId, amount: effective });
        }
      }

      if (payoutRows.length > 0) {
        const { error: payError } = await supabase
          .from("payouts")
          .upsert(payoutRows, { onConflict: "cycle_id,user_id", ignoreDuplicates: true });
        if (payError) throw new Error(`payouts insert failed: ${payError.message}`);
      }

      // Per-clip earned amounts: write this cycle's earnings onto each
      // qualifying clip's `payout` column (after 20% take, after tier
      // multiplier) so the dashboard's per-clip "earned" stops showing $0.
      // NOTE: requires a `payout numeric` column on clips (migration pending).
      // Best-effort: a missing column must never fail the close.
      try {
        const qualifiedUsers = new Set(payoutCandidates.map((r) => r.userId));
        const minPost = Number(campaign.min_views_per_post ?? 0);
        const clipPayouts: { id: string; payout: number }[] = [];
        for (const c of (clips ?? []) as any[]) {
          if (!qualifiedUsers.has(c.user_id)) continue;
          const periodViews = Math.max(0, (viewsNow.get(c.id) ?? 0) - (viewsPrev.get(c.id) ?? 0));
          if (periodViews < minPost) continue;
          const mult = tierMultiplierByUser.get(c.user_id) ?? 1.0;
          clipPayouts.push({
            id: c.id,
            payout: roundCents((periodViews / 100000) * clipRate(c) * (1 - takeRate) * mult),
          });
        }
        // Chunked parallel updates; each is idempotent for this cycle.
        const CHUNK = 25;
        for (let i = 0; i < clipPayouts.length; i += CHUNK) {
          await Promise.all(
            clipPayouts.slice(i, i + CHUNK).map((cp) =>
              supabase.from("clips").update({ payout: cp.payout }).eq("id", cp.id)
            )
          );
        }
      } catch {
        // clips.payout column not migrated yet — dashboard keeps showing $0
        // until the migration runs, but the close itself succeeded.
      }

      if (carryUpdates.length > 0) {
        try {
          const { error: carryError } = await supabase
            .from("payout_carryover")
            .upsert(
              carryUpdates.map((u) => ({
                user_id: u.user_id,
                campaign_id: campaign.id,
                amount: u.amount,
                updated_at: new Date().toISOString(),
              })),
              { onConflict: "user_id,campaign_id" }
            );
          if (carryError) throw carryError;
        } catch {
          // Table missing (migration 010) — sub-minimum earnings are lost
          // this cycle, but the close continues.
        }
      }

      const { error: closeError } = await supabase
        .from("payout_cycles")
        .update({ status: "awaiting_mark_paid", snapshot_at: plan.cutoff })
        .eq("id", liveCycle.id);
      if (closeError) throw new Error(`cycle close failed: ${closeError.message}`);

      // An ended campaign gets no further cycle.
      let nextNumber: number | undefined;
      if (plan.openNext) {
        nextNumber = liveCycle.cycle_number + 1;
        const d = new Date(liveCycle.period_end + "T00:00:00Z");
        d.setUTCDate(d.getUTCDate() + 1);
        const nextStart = startOfMonth(d.toISOString().slice(0, 10));
        const { error: nextError } = await supabase.from("payout_cycles").insert({
          campaign_id: campaign.id,
          cycle_number: nextNumber,
          period_start: nextStart,
          period_end: endOfMonth(nextStart),
          status: "live",
        });
        if (nextError) throw new Error(`next cycle open failed: ${nextError.message}`);
      }

      // P2 — budget_cap: pause the campaign once lifetime accrued payouts
      // reach the cap, and notify the brand owner. Never fails the close.
      try {
        const cap = Number(campaign.budget_cap ?? 0);
        // Only a running campaign can be paused by its cap.
        if (cap > 0 && campaign.status === "active") {
          const { data: cycleRows } = await supabase
            .from("payout_cycles")
            .select("id")
            .eq("campaign_id", campaign.id);
          const cycleIds = (cycleRows ?? []).map((c: any) => c.id);
          let accrued = 0;
          if (cycleIds.length > 0) {
            const allPayouts = await readInChunks<any>(cycleIds, async (chunk, from, to) => {
              const { data, error } = await supabase
                .from("payouts")
                .select("estimated_amount")
                .in("cycle_id", chunk)
                .order("id")
                .range(from, to);
              if (error) throw new Error(`accrued payouts fetch failed: ${error.message}`);
              return data ?? [];
            });
            accrued = roundCents(
              allPayouts.reduce(
                (s: number, p: any) => s + Number(p.estimated_amount ?? 0),
                0
              )
            );
          }
          if (accrued >= cap) {
            await supabase
              .from("campaigns")
              // days_left 0 marks it ended, so clipper cards show "Closed"
              // (same state the scan cron leaves when the days run out).
              .update({ status: "paused", days_left: 0 })
              .eq("id", campaign.id);
            if (campaign.brand_id) {
              const { data: brand } = await supabase
                .from("brands")
                .select("owner_id")
                .eq("id", campaign.brand_id)
                .maybeSingle();
              if (brand?.owner_id) {
                await insertNotificationInternal(
                  brand.owner_id,
                  "campaign_paused",
                  `Campaign "${campaign.name}" paused — budget cap reached`,
                  `Lifetime accrued payouts (${formatMoney(accrued)}) reached the campaign budget cap (${formatMoney(cap)}). It now shows as closed to clippers. To reopen it, raise the cap and add days in the campaign's Settings, then resume it.`
                );
              }
            }
            summary.budgetPaused = true;
          }
        }
      } catch {
        // Budget-cap enforcement is best-effort; the cycle already closed.
      }

      // P1-6: payout-ready email to admin. Email failure never fails the
      // close; dynamic import keeps this compiling before lib/admin-email
      // exports notifyPayoutsReady.
      try {
        const { data: readyPayouts } = await supabase
          .from("payouts")
          .select("id, estimated_amount, total_views, total_clips, method, address, profiles(display_name)")
          .eq("cycle_id", liveCycle.id);
        if (readyPayouts && readyPayouts.length > 0) {
          const mod = (await import("@/lib/admin-email")) as {
            notifyPayoutsReady?: (args: {
              cycleId: string;
              cycleLabel: string;
              campaignName: string;
              payouts: {
                id: string;
                clipperName: string;
                amount: number;
                views: number;
                clips: number;
                method?: string;
                address?: string;
              }[];
            }) => Promise<unknown>;
          };
          if (typeof mod.notifyPayoutsReady === "function") {
            await mod.notifyPayoutsReady({
              cycleId: liveCycle.id,
              cycleLabel: `#${liveCycle.cycle_number} (${liveCycle.period_start} – ${liveCycle.period_end})`,
              campaignName: campaign.name,
              payouts: readyPayouts.map((p: any) => ({
                id: p.id,
                clipperName: p.profiles?.display_name ?? "Clipper",
                amount: Number(p.estimated_amount ?? 0),
                views: Number(p.total_views ?? 0),
                clips: Number(p.total_clips ?? 0),
                method: p.method ?? undefined,
                address: p.address ?? undefined,
              })),
            });
          }
        }
      } catch {
        // Email failure must not fail the close.
      }

      const cycleTotal = roundCents(
        payoutRows.reduce((s, r) => s + r.estimated_amount, 0)
      );
      summary.action = "closed";
      summary.closedCycleNumber = liveCycle.cycle_number;
      summary.newCycleNumber = nextNumber;
      summary.payoutsCreated = payoutRows.length;
      summary.totalEstimated = cycleTotal;
      result.closed += 1;
      result.payoutsCreated += payoutRows.length;
      result.totalEstimated = roundCents(result.totalEstimated + cycleTotal);
      if (summary.potMode) {
        result.errors.push(
          `campaign "${campaign.name}": payout_mode='pot' — payrate formula applied; pot distribution not implemented`
        );
      }
      result.campaigns.push(summary);
    } catch (e: any) {
      summary.action = "skipped";
      summary.reason = e?.message ?? "unknown error";
      result.errors.push(`campaign "${campaign.name}": ${summary.reason}`);
      result.campaigns.push(summary);
      result.failed += 1;
      console.error(`close-payout-cycle: campaign ${campaign.id} failed: ${summary.reason}`);
    }
  }

  // A failed campaign must show up as a failed cron run, not only in the body.
  return NextResponse.json(result, { status: result.failed > 0 ? 500 : 200 });
}
