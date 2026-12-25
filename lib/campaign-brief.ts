/** What a campaign asks for, as the plain lines its page shows. Pure. */
import { formatPayoutMethods } from "./campaign-payout-methods.ts";
import { reviewReason } from "./clip-status.ts";
import { postPlatforms } from "./reel-types.ts";
import { PROMO_FORMATS } from "./content-options.ts";
import { formatTight } from "./format.ts";
import { formatViewCap } from "./view-cap.ts";
import type { Owed } from "./payout-request.ts";
import { PLATFORM_LABELS, type Campaign, type Clip } from "./types.ts";

export interface BriefRow {
  label: string;
  value: string;
  /** The words on its copy button, for text the clipper has to paste. */
  copy?: string;
}

export type CampaignPhase = "active" | "paused" | "ended";

/** The daily scan pauses a campaign when its days run out, so 0 days = ended.
 *  Every other status but active takes no clips and counts no views: paused. */
export function phaseOf(c: Pick<Campaign, "status" | "daysLeft">): CampaignPhase {
  if (c.daysLeft <= 0) return "ended";
  return c.status === "active" ? "active" : "paused";
}

const SHAPES: Record<string, string> = { "9:16": "vertical 9:16", "1:1": "square 1:1", "16:9": "wide 16:9" };
const count = (n: number) => n.toLocaleString("en-US");
const withMark = (mark: "#" | "@", words: string[] = []) =>
  words.filter(Boolean).map((w) => (w.startsWith(mark) ? w : mark + w)).join(" ");

function lengthText({ minDurationSec: min, maxDurationSec: max }: Campaign): string {
  if (min && max) return `${min} to ${max} seconds`;
  if (min) return `At least ${min} seconds`;
  return max ? `Up to ${max} seconds` : "";
}

function whoCanJoin(c: Campaign): string {
  if (c.eligibilityType === "invite_only") return "Invited clippers only";
  const followers = Math.max(c.visibilityMinFollowers ?? 0, c.eligibilityType === "followers" ? (c.minFollowers ?? 0) : 0);
  const needs = [
    followers && `${count(followers)}+ followers on a verified account`,
    c.eligibilityType === "engagement" && c.minAvgViews && `${count(c.minAvgViews)}+ average views per clip`,
  ].filter(Boolean);
  return needs.join(" and ") || "Everyone";
}

/** Every requirement once, in the order a clipper needs them. */
export function briefRows(c: Campaign): BriefRow[] {
  const formats = (c.promoFormats ?? []).map((f) => PROMO_FORMATS.find((o) => o.value === f)?.label ?? f);
  const shapes = (c.aspectRatios ?? []).map((r) => SHAPES[r] ?? r);
  const clips = c.minClipsExpected ?? 1;
  const rows: BriefRow[] = [
    { label: "Post on", value: postPlatforms(c).map((p) => PLATFORM_LABELS[p] ?? p).join(", ") },
    { label: "Hashtags", value: withMark("#", c.requiredHashtags), copy: "Copy hashtags" },
    { label: "Tag", value: withMark("@", c.requiredTags), copy: "Copy tags" },
    { label: "Format", value: [...formats, ...shapes].join(", ") },
    { label: "Length", value: lengthText(c) },
    // After joining only: BEFORE_JOINING leaves it out of what visitors see.
    { label: "Max paid views", value: c.maxPaidViewsPerClip ? `${formatViewCap(c.maxPaidViewsPerClip)} per post` : "" },
    { label: "How many", value: `At least ${clips} clip${clips === 1 ? "" : "s"}` },
    { label: "Accounts", value: c.accountLimit ? `Up to ${c.accountLimit}` : "" },
    { label: "Upload by", value: "24 hours after you post" },
    { label: "Approval", value: c.requiresPreapproval ? "The brand wants to see clips before you post. Ask support how to send yours" : "" },
    { label: "Who can join", value: whoCanJoin(c) },
    { label: "Paid by", value: formatPayoutMethods(c.payoutMethods) },
  ];
  return rows.filter((r) => r.value);
}

const BEFORE_JOINING = ["Post on", "Who can join", "Paid by"];

/** What someone needs to decide whether to join; the rest opens after joining. */
export const joinRows = (c: Campaign): BriefRow[] => briefRows(c).filter((r) => BEFORE_JOINING.includes(r.label));

const BULLET = /^(?:[-*•]|\d{1,2}[.)])\s+/;
const MAX_RULE = 160;
const MAX_LISTED = 12;
/** Longer than this is cut short with "Read all rules", which needs plain text. */
const MAX_LIST_CHARS = 800;

/** Short one-line rules become a list; anything else stays as the brand wrote it. */
export function rulesOf(raw: string | null | undefined): { list: string[] } | { text: string } | null {
  const text = raw?.trim();
  if (!text) return null;
  const lines = text.split("\n").map((l) => l.trimEnd()).filter(Boolean);
  const plain = text.length <= MAX_LIST_CHARS && lines.length > 1 && lines.length <= MAX_LISTED && lines.every((l) => l.length <= MAX_RULE && !/^\s|:$/.test(l));
  return plain ? { list: lines.map((l) => l.replace(BULLET, "")) } : { text };
}

/** What a clipper should know about a clip's pay, by clip id: why it earned
 *  nothing, why it was turned down, or which of its views count. */
export function clipNotes(
  c: Pick<Campaign, "id" | "minViewsPerPost" | "status" | "daysLeft">,
  clips: readonly Pick<Clip, "id" | "trackingStatus" | "views" | "payout" | "reviewNote">[],
  owed: (Pick<Owed, "held" | "counted"> & Partial<Pick<Owed, "capped">>) | null
): Record<string, string> {
  const phase = phaseOf(c);
  const held = owed?.held.find((h) => h.campaignId === c.id);

  const noteFor = (clip: (typeof clips)[number]): string => {
    const reason = reviewReason(clip.trackingStatus, clip.reviewNote);
    if (reason) return clip.trackingStatus === "flagged" ? `Not counted for pay. ${reason.body}` : reason.body;
    if (clip.trackingStatus !== "tracking") return "";
    const cap = owed?.capped?.[clip.id];
    if (cap) return `Paid for the first ${formatViewCap(cap)} views. Views above that earn nothing`;
    const views = owed?.counted[clip.id] ?? clip.views;
    const paid = clip.payout > 0;
    if (!paid && views < c.minViewsPerPost) {
      const under = `Under ${count(c.minViewsPerPost)} views`;
      return phase === "active" ? `${under}, so it doesn’t count yet` : `${under} when the campaign stopped, so it doesn’t count`;
    }
    if (held && phase === "active") return `${paid ? "New views count" : "Counts"} once you reach ${formatTight(held.need)} views in total`;
    if (held && !paid) return `The campaign ${phase === "ended" ? "needed" : "needs"} ${formatTight(held.need)} views in total`;
    if (phase !== "active" && formatTight(views) !== formatTight(clip.views)) {
      return `Only the ${formatTight(views)} views from before the campaign stopped count`;
    }
    return "";
  };
  return Object.fromEntries(clips.map((x) => [x.id, noteFor(x)]).filter(([, note]) => note));
}
