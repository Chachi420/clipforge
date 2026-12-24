"use client";

import { safeHref } from "@/lib/safe-url";
import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { Badge, Card, EmptyState, PlatformDot } from "@/components/ui";
import { PLATFORM_LABELS, type Bounty, type BrandCampaign, type CampaignClipperRow, type Clip, type TrackingStatus } from "@/lib/types";
import { formatCompact, formatMoney } from "@/lib/format";
import BountyManager from "./BountyManager";
import CampaignSettingsForm from "./CampaignSettingsForm";
import InviteManager from "./InviteManager";
import RandomiserPanel from "./RandomiserPanel";
import CampaignBriefDisplay from "@/components/CampaignBriefDisplay";

const TRACKING_TONES: Record<TrackingStatus, "green" | "default" | "red" | "amber"> = {
  tracking: "green",
  not_tracking: "default",
  flagged: "red",
  pending_review: "amber",
};

const TRACKING_LABELS: Record<TrackingStatus, string> = {
  tracking: "Tracking",
  not_tracking: "Not tracking",
  flagged: "Flagged",
  pending_review: "Pending review",
};

const BASE_TABS = ["Brief", "Clips", "Clippers", "Bounties", "Randomiser", "Settings"] as const;
type Tab = (typeof BASE_TABS)[number] | "Invites";

export default function CampaignTabs({
  campaign,
  clips,
  clippers,
  bounties,
}: {
  campaign: BrandCampaign;
  clips: Clip[];
  clippers: CampaignClipperRow[];
  bounties: Bounty[];
}) {
  const [tab, setTab] = useState<Tab>("Clips");
  const isInviteOnly = campaign.eligibilityType === "invite_only";
  const tabs: Tab[] = isInviteOnly ? [...BASE_TABS, "Invites"] : [...BASE_TABS];

  return (
    <div>
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-line/10">
        {tabs.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`whitespace-nowrap px-4 py-2.5 text-sm font-semibold transition-colors ${
              tab === t
                ? "border-b-2 border-ink text-ink"
                : "border-b-2 border-transparent text-ink-faint hover:text-ink"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "Brief" && <CampaignBriefDisplay campaign={campaign} twoColumn />}
      {tab === "Clips" && <ClipsTab clips={clips} />}
      {tab === "Clippers" && <ClippersTab clippers={clippers} />}
      {tab === "Bounties" && <BountyManager campaignId={campaign.id} initial={bounties} />}
      {tab === "Randomiser" && (
        <RandomiserPanel campaignId={campaign.id} enabled={campaign.randomiserEnabled ?? false} />
      )}
      {tab === "Settings" && <CampaignSettingsForm campaign={campaign} />}
      {tab === "Invites" && isInviteOnly && <InviteManager campaignId={campaign.id} />}
    </div>
  );
}

function ClipsTab({ clips }: { clips: Clip[] }) {
  if (clips.length === 0) {
    return (
      <EmptyState
        title="No clips yet"
        body="Clips our team approves for this campaign will show up here with verified views, engagement, and tracking status."
      />
    );
  }
  return (
    <Card className="overflow-hidden">
      {/* Phones: stacked clip cards instead of a 720px table. */}
      <ul className="divide-y divide-line/10 sm:hidden">
        {clips.map((c) => (
          <li
            key={c.id}
            className={`px-4 py-4 ${
              c.trackingStatus === "flagged"
                ? "bg-red-500/[0.07]"
                : c.trackingStatus === "pending_review"
                  ? "bg-amber-500/[0.07]"
                  : ""
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2 text-sm text-ink-soft">
                <PlatformDot platform={c.platform} />
                <span className="truncate">@{c.accountHandle}</span>
              </span>
              <Badge tone={TRACKING_TONES[c.trackingStatus]}>{TRACKING_LABELS[c.trackingStatus]}</Badge>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
              <span><span className="font-semibold text-ink">{formatCompact(c.views)}</span> views</span>
              <span>{formatCompact(c.likes)} likes</span>
              <span>{c.engagementPct}% engagement</span>
            </div>
            <a
              href={safeHref(c.postUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-ink underline decoration-ink/30 underline-offset-2"
            >
              View post <ExternalLink size={13} />
            </a>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="divide-x divide-line/5 border-b border-line/10 text-left text-xs sm:text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
              <th className="px-4 py-3">Platform</th>
              <th className="px-4 py-3">Account</th>
              <th className="px-4 py-3 text-right">Views</th>
              <th className="px-4 py-3 text-right">Likes</th>
              <th className="px-4 py-3 text-right">Engagement</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Post</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/10">
            {clips.map((c) => (
              <tr
                key={c.id}
                className={`transition hover:bg-ink/[0.03] ${
                  c.trackingStatus === "flagged"
                    ? "bg-red-500/[0.07]"
                    : c.trackingStatus === "pending_review"
                      ? "bg-amber-500/[0.07]"
                      : ""
                }`}
              >
                <td className="px-4 py-3">
                  <span className="flex items-center gap-2 text-ink-soft">
                    <PlatformDot platform={c.platform} />
                    {PLATFORM_LABELS[c.platform]}
                  </span>
                </td>
                <td className="px-4 py-3 text-ink-soft">@{c.accountHandle}</td>
                <td className="px-4 py-3 text-right font-semibold text-ink">
                  {formatCompact(c.views)}
                </td>
                <td className="px-4 py-3 text-right text-ink-soft">{formatCompact(c.likes)}</td>
                <td className="px-4 py-3 text-right text-ink-soft">{c.engagementPct}%</td>
                <td className="px-4 py-3">
                  <Badge tone={TRACKING_TONES[c.trackingStatus]}>
                    {TRACKING_LABELS[c.trackingStatus]}
                  </Badge>
                </td>
                <td className="px-4 py-3">
                  <a
                    href={safeHref(c.postUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sm font-medium text-ink underline decoration-ink/30 underline-offset-2 hover:decoration-ink"
                  >
                    View <ExternalLink size={13} />
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function ClippersTab({ clippers }: { clippers: CampaignClipperRow[] }) {
  if (clippers.length === 0) {
    return (
      <EmptyState
        title="No clippers yet"
        body="Clippers participating in this campaign will appear here with their clip counts, views, and earnings."
      />
    );
  }
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm sm:min-w-[560px]">
          <thead>
            <tr className="border-b border-line/10 text-left text-xs sm:text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
              <th className="px-4 py-3">Clipper</th>
              <th className="px-4 py-3 text-right">Clips</th>
              <th className="px-4 py-3 text-right">Views</th>
              <th className="px-4 py-3 text-right">Earnings</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/10">
            {clippers.map((c) => (
              <tr key={c.userId} className="transition hover:bg-ink/[0.03]">
                <td className="px-4 py-3 font-medium text-ink">{c.displayName}</td>
                <td className="px-4 py-3 text-right text-ink-soft">{c.clips}</td>
                <td className="px-4 py-3 text-right font-semibold text-ink">
                  {formatCompact(c.views)}
                </td>
                <td className="px-4 py-3 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatMoney(c.earnings)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
