/** What a campaign asks for, as the plain lines its page shows. Pure. */
import { formatPayoutMethods } from "./campaign-payout-methods.ts";
import { PROMO_FORMATS } from "./content-options.ts";
import { takeRateOf } from "./payout-math.ts";
import { formatTight } from "./format.ts";
import type { Owed } from "./payout-request.ts";
import { PLATFORM_LABELS, type Campaign, type Clip } from "./types.ts";

export interface BriefRow {
  label: string;
  value: string;
  /** The words on its copy button, for text the clipper has to paste. */
  copy?: string;
}

export type CampaignPhase = "active" | "paused" | "private" | "pending" | "ended";

/** The daily scan pauses a campaign when its days run out, so 0 days = ended. */
export function phaseOf(c: Pick<Campaign, "status" | "daysLeft">): CampaignPhase {
  return c.daysLeft <= 0 ? "ended" : c.status;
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
  if (c.status === "private" || c.eligibilityType === "invite_only") return "Invited clippers only";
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
  const fee = takeRateOf(c.platformTakeRate) * 100;
  const rows: BriefRow[] = [
    { label: "Post on", value: c.platforms.map((p) => PLATFORM_LABELS[p] ?? p).join(", ") },
    { label: "Hashtags", value: withMark("#", c.requiredHashtags), copy: "Copy hashtags" },
    { label: "Tag", value: withMark("@", c.requiredTags), copy: "Copy tags" },
    { label: "Format", value: [...formats, ...shapes].join(", ") },
    { label: "Length", value: lengthText(c) },
    { label: "How many", value: `At least ${clips} clip${clips === 1 ? "" : "s"}` },
    { label: "Accounts", value: c.accountLimit ? `Up to ${c.accountLimit}` : "" },
    { label: "Upload by", value: "24 hours after you post" },
    { label: "Approval", value: c.requiresPreapproval ? "The brand reviews each clip before it goes live" : "" },
    { label: "Who can join", value: whoCanJoin(c) },
    { label: "Paid by", value: formatPayoutMethods(c.payoutMethods) },
    { label: "Our fee", value: fee ? `${Number(fee.toFixed(2))}% of what you earn` : "None" },
  ];
  return rows.filter((r) => r.value);
}

const BULLET = /^(?:[-*•]|\d{1,2}[.)])\s+/;
const MAX_RULE = 160;
const MAX_LISTED = 12;

/** Short one-line rules become a list; anything else stays as the brand wrote it. */
export function rulesOf(raw: string | null | undefined): { list: string[] } | { text: string } | null {
  const text = raw?.trim();
  if (!text) return null;
  const lines = text.split("\n").map((l) => l.trimEnd()).filter(Boolean);
  const plain = lines.length > 1 && lines.length <= MAX_LISTED && lines.every((l) => l.length <= MAX_RULE && !/^\s|:$/.test(l));
  return plain ? { list: lines.map((l) => l.replace(BULLET, "")) } : { text };
}

/** Why an approved clip has earned nothing, by clip id. */
export function clipNotes(
  c: Pick<Campaign, "minViewsPerPost" | "status" | "daysLeft">,
  clips: readonly Pick<Clip, "id" | "trackingStatus" | "views">[],
  held: Owed["held"][number] | undefined
): Record<string, string> {
  const over = phaseOf(c) === "ended";
  const noteFor = (clip: { views: number }) => {
    if (clip.views < c.minViewsPerPost) return `Under ${count(c.minViewsPerPost)} views, so it ${over ? "didn’t count" : "doesn’t count yet"}`;
    if (held) return over ? `The campaign needed ${formatTight(held.need)} views in total` : `Counts once you reach ${formatTight(held.need)} views in total`;
    return "";
  };
  return Object.fromEntries(clips.filter((x) => x.trackingStatus === "tracking").map((x) => [x.id, noteFor(x)]).filter(([, n]) => n));
}
