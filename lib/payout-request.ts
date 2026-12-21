/**
 * What a clipper is owed at the moment they ask to be paid: for every tracking
 * clip, the views gained since it was last paid, priced at its campaign's
 * rate. Pure; lib/payout-owed.ts does the reading.
 *
 * A clip or campaign under a minimum-view threshold is left out entirely, so
 * its views stay unpaid and count once it qualifies.
 */
import { roundCents } from "./payout-math.ts";
import { usableCap } from "./view-cap.ts";

export interface CampaignTerms {
  rate: number;
  minViewsPerPost: number;
  minViewsTotal: number;
  /** The clipper's follower-tier multiplier in this campaign. */
  multiplier: number;
  bountyRates: Map<string, number>;
  /** Most views one post is paid for; null = no cap (lib/view-cap.ts). */
  maxViewsPerClip: number | null;
}

export interface OwedClip {
  id: string;
  campaignId: string;
  bountyId: string | null;
  /** False when the clip is from a page its clipper hasn't verified: it earns
   *  the campaign's rate without the follower-tier multiplier. */
  earnsBonus: boolean;
  /** Latest views, and the views it starts counting from (lib/payout-views). */
  now: number;
  prev: number;
  /** clips.paid_views as read, so the write can check nothing changed. */
  paidViews: number | null;
  /** Views kept payable after the cap was lowered (clips.cap_kept_views); 0 if none. */
  keptViews: number;
}

export interface Owed {
  total: number;
  lines: { campaignId: string; amount: number; views: number; clips: number }[];
  clips: { id: string; campaignId: string; expected: number | null; paid_views: number; payout: number }[];
  /** Campaigns still under their total-views minimum: the views that count so
   *  far, and what they will add to the balance. Never part of `total`. */
  held: { campaignId: string; views: number; need: number; amount: number }[];
  /** Clip id → the views its pay is worked out from. A stopped campaign's clips
   *  keep being scanned, so a clip can show more views than count. */
  counted: Record<string, number>;
  /** Clip id → the cap it has reached, for the tag. Only clips at their limit. */
  capped: Record<string, number>;
}

export function computeRequest(clips: OwedClip[], terms: Map<string, CampaignTerms>): Owed {
  const owed: Owed = { total: 0, lines: [], clips: [], held: [], counted: Object.fromEntries(clips.map((c) => [c.id, c.now])), capped: {} };
  for (const [campaignId, t] of terms) {
    const posts = clips.filter((c) => c.campaignId === campaignId && c.now >= t.minViewsPerPost);
    const counted = posts.reduce((sum, c) => sum + c.now, 0);
    const short = counted < t.minViewsTotal;
    const cap = usableCap(t.maxViewsPerClip);
    const line = { campaignId, amount: 0, views: 0, clips: 0 };
    for (const c of posts) {
      // Views already kept stay payable when the cap is lowered. The paid
      // views stored are the capped ones, so raising the cap later pays the rest.
      const limit = cap === null ? Infinity : Math.max(cap, c.keptViews);
      const usable = Math.min(c.now, limit);
      if (cap !== null && c.now >= limit) owed.capped[c.id] = limit;
      const gained = Math.max(0, usable - c.prev);
      const rate = (c.bountyId ? t.bountyRates.get(c.bountyId) : undefined) ?? t.rate;
      const payout = roundCents((gained / 100_000) * rate * (c.earnsBonus ? t.multiplier : 1));
      if (payout <= 0) continue;
      if (!short) owed.clips.push({ id: c.id, campaignId, expected: c.paidViews, paid_views: usable, payout });
      line.amount = roundCents(line.amount + payout);
      line.views += gained;
      line.clips += 1;
    }
    if (short) owed.held.push({ campaignId, views: counted, need: t.minViewsTotal, amount: line.amount });
    if (short || line.clips === 0) continue;
    owed.lines.push(line);
    owed.total = roundCents(owed.total + line.amount);
  }
  return owed;
}

/**
 * Adds what each clip has earned: money already requested or paid
 * (clips.payout, moved by request_payout) plus what is owed now. Requesting
 * moves an amount from the second to the first, so nothing counts twice.
 * Null when the balance could not be read: a partial figure would look final.
 */
export function withEarned<T extends { id: string; payout: number }>(
  clips: readonly T[],
  owed: Owed | null
): (T & { earned: number | null; maxReached: number | null })[] {
  const now = new Map(owed?.clips.map((c) => [c.id, c.payout]));
  return clips.map((c) => ({
    ...c,
    earned: owed ? roundCents(c.payout + (now.get(c.id) ?? 0)) : null,
    maxReached: owed?.capped[c.id] ?? null,
  }));
}
