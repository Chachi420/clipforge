"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Link2, Upload } from "lucide-react";
import Header from "@/components/Header";
import UploadClipDialog from "@/components/UploadClipDialog";
import { Badge, Button, Card, NightCard, ProgressBar, Stat, inputCls } from "@/components/ui";
import { joinCampaign, type EligibilityCheck } from "@/lib/eligibility";
import { CAMPAIGN_STATUS_LABELS, type Bounty, type Campaign, type PayoutCycle } from "@/lib/types";
import { formatCompact, formatMoney } from "@/lib/format";
import { formatPayoutMethods } from "@/lib/campaign-payout-methods";
import CampaignBriefDisplay from "@/components/CampaignBriefDisplay";
import CampaignResources from "@/components/CampaignResources";
import { call } from "@/lib/action-result";

/** "Need 5K followers — your biggest verified account has 2.1K…" */
function missingMessage(e: EligibilityCheck): string {
  const m = e.missing;
  if (!m) return e.reason ?? "You don't meet this campaign's requirements.";
  const tight = (n: number) => formatCompact(n).replace(/\.0([KMB])$/, "$1");
  const subject =
    m.metric === "followers"
      ? "your biggest verified account has"
      : "your approved clips average";
  const fix = m.metric === "followers" ? "Verify more accounts or grow your audience to join." : "Get more clips approved to raise it.";
  return `Need ${tight(m.need)} ${m.metric} — ${subject} ${tight(m.have)}. ${fix}`;
}

function statusTone(status: Campaign["status"]) {
  if (status === "active") return "success";
  if (status === "paused" || status === "pending") return "warning";
  return "default";
}

export default function CampaignDetail({
  campaign, bounties, clipCount, clipTable, cycles, eligibility, openUpload = false,
}: {
  campaign: Campaign; bounties: Bounty[]; clipCount: number | null; clipTable: ReactNode; cycles: PayoutCycle[] | null;
  /** Opened by Upload clips on the dashboard (?upload=1). */
  openUpload?: boolean;
  eligibility?: EligibilityCheck | null;
}) {
  const [showUpload, setShowUpload] = useState(openUpload && !!campaign.isJoined && campaign.status === "active");
  const [bountyQuery, setBountyQuery] = useState("");
  const [cycleTab, setCycleTab] = useState<"pending" | "paid">("pending");
  const [joining, setJoining] = useState(false);
  const [joined, setJoined] = useState(!!campaign.isJoined);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  function closeUpload() {
    setShowUpload(false);
    // Drop ?upload=1 so a reload doesn't open the box again.
    if (openUpload) window.history.replaceState(null, "", window.location.pathname);
  }

  async function handleJoin() {
    setJoining(true);
    setJoinError(null);
    try {
      await call(joinCampaign(campaign.id));
      setJoined(true);
    } catch (e: any) {
      setJoinError(e.message ?? "Could not join campaign.");
    } finally {
      setJoining(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
    } catch {
      /* clipboard unavailable — still show feedback */
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  const shownBounties = bounties.filter((b) =>
    b.name.toLowerCase().includes(bountyQuery.toLowerCase())
  );
  const liveCycle = cycles?.find((c) => c.status === "live");
  const pendingCycles = (cycles ?? []).filter((c) => c.status !== "live" && c.status !== "paid");
  const paidCycles = (cycles ?? []).filter((c) => c.status === "paid");

  return (
    <>
      <Header
        title={campaign.name}
        subtitle="Campaign details"
        action={
          <Button variant="primary" onClick={() => setShowUpload(true)} disabled={!joined}>
            <Upload size={15} /> Upload clips
          </Button>
        }
      />
      <div className="space-y-6 px-4 py-6 sm:px-8 sm:py-8">
        {/* Top row: back link, badges, secondary actions */}
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/dashboard/campaigns" className="flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink">
            <ArrowLeft size={16} /> Campaigns
          </Link>
          <Badge tone={statusTone(campaign.status)}>{CAMPAIGN_STATUS_LABELS[campaign.status]}</Badge>
          <Badge>{formatPayoutMethods(campaign.payoutMethods)}</Badge>
          <Badge>{campaign.daysLeft} days left</Badge>
          <div className="flex-1" />
          <Button variant="outline" onClick={copyLink}>
            {copied ? <Check size={15} /> : <Link2 size={15} />} {copied ? "Copied" : "Copy link"}
          </Button>
          {!joined && campaign.status === "active" && (
            <Button
              variant="outline"
              onClick={handleJoin}
              disabled={joining || (eligibility != null && !eligibility.eligible)}
            >
              {joining ? "Joining…" : "Join campaign"}
            </Button>
          )}
          {joined && (
            <span className="flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-2 text-sm font-semibold text-paper">
              <Check size={15} aria-hidden /> You&apos;re in
            </span>
          )}
        </div>
        {eligibility && !eligibility.eligible && !joined && (
          <p role="alert" className="rounded-card border border-status-warning/25 bg-status-warning/10 px-4 py-3 text-sm text-ink">
            {missingMessage(eligibility)}{" "}
            <Link href="/dashboard/accounts" className="font-semibold underline underline-offset-2 hover:text-ink">
              Verify accounts
            </Link>
          </p>
        )}
        {joinError && (
          <p role="alert" className="rounded-card border border-status-error/25 bg-status-error/10 px-4 py-3 text-sm text-status-error">
            {joinError}
          </p>
        )}
        {!joined && campaign.status === "active" && (!eligibility || eligibility.eligible) && (
          <div className="rounded-card border border-line/10 bg-surface p-4 text-sm text-ink-soft">
            Join this campaign to start submitting clips and earning.
          </div>
        )}

        {/* LIVE cycle — the money view first */}
        {liveCycle && (
          <NightCard className="p-6">
            <div className="micro-label text-white/50">Current cycle · Live</div>
            <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="tnum display text-4xl font-bold tracking-tight text-white">
                {formatMoney(liveCycle.estimatedAmount)}
              </span>
              <span className="text-sm text-white/60">Estimated — updates as views accrue</span>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3">
              <div>
                <div className="text-xs sm:text-[11px] font-semibold uppercase tracking-wider text-white/50">Verified views</div>
                <div className="tnum mt-1 text-2xl font-bold text-white">{formatCompact(liveCycle.totalViews)}</div>
              </div>
              <div>
                <div className="text-xs sm:text-[11px] font-semibold uppercase tracking-wider text-white/50">Your clips</div>
                <div className="tnum mt-1 text-2xl font-bold text-white">{liveCycle.totalClips}</div>
              </div>
              <div>
                <div className="text-xs sm:text-[11px] font-semibold uppercase tracking-wider text-white/50">Cycle dates</div>
                <div className="tnum mt-1 text-sm font-semibold text-white">
                  {liveCycle.periodStart} → {liveCycle.periodEnd}
                </div>
              </div>
            </div>
          </NightCard>
        )}

        {/* Key numbers — one compact strip instead of a tall card */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card className="p-4">
            <Stat label="Rate per 100K" value={formatMoney(campaign.ratePer100k)} sub="per 100K verified views" />
          </Card>
          <Card className="p-4">
            <Stat
              label="Budget"
              value={campaign.budgetCap != null ? formatMoney(campaign.budgetCap) : "Open"}
              sub={campaign.budgetCap != null ? "campaign budget cap" : "no cap set"}
            />
          </Card>
          <Card className="p-4">
            <Stat
              label="Min views"
              value={formatCompact(campaign.minViewsPerPost)}
              sub={campaign.minViewsTotal > 0 ? `per post · ${formatCompact(campaign.minViewsTotal)} total` : "per post"}
            />
          </Card>
          <Card className="p-4">
            <Stat label="Started" value={campaign.startDate} sub={`${campaign.daysLeft} days left`} />
          </Card>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-3">
          {/* Main column: the brief, then bounties */}
          <div className="min-w-0 space-y-6 lg:col-span-2">
            <section>
              <h3 className="display mb-3 text-lg">Campaign brief</h3>
              {joined ? (
                <CampaignBriefDisplay campaign={campaign} showResources={false} />
              ) : (
                <Card className="space-y-3 p-6">
                  <p className="text-sm text-ink-soft">
                    The full brief — content guidelines, do&apos;s and don&apos;ts, and payout terms — unlocks when you join.
                  </p>
                  <div className="space-y-2" aria-hidden>
                    <div className="h-3 w-full rounded bg-ink/5" />
                    <div className="h-3 w-11/12 rounded bg-ink/5" />
                    <div className="h-3 w-4/5 rounded bg-ink/5" />
                  </div>
                  {campaign.status === "active" && (
                    <Button variant="outline" onClick={handleJoin} disabled={joining || (eligibility != null && !eligibility.eligible)}>
                      {joining ? "Joining…" : "Join to reveal the brief"}
                    </Button>
                  )}
                </Card>
              )}
            </section>

            {/* Bounties — only when the campaign has any */}
            {bounties.length > 0 && (
              <Card className="p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-ink">Campaign bounties</h3>
                    <p className="text-sm text-ink-faint">Special incentive rates with qualification requirements.</p>
                  </div>
                  {bounties.length > 3 && (
                    <input value={bountyQuery} onChange={(e) => setBountyQuery(e.target.value)}
                      placeholder="Search bounties…" aria-label="Search bounties" className={`${inputCls} max-w-xs`} />
                  )}
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {shownBounties.map((b) => (
                    <div key={b.id} className="rounded-card border border-line/10 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-ink">{b.name}</span>
                        <Badge tone={b.isActive ? "success" : "default"}>{b.isActive ? "Active" : "Ended"}</Badge>
                      </div>
                      <div className="tnum mt-1 text-sm font-semibold text-ink">${b.ratePer100k}/100K</div>
                      {b.requirements && <div className="mt-2 text-xs text-ink-faint">Requires: {b.requirements}</div>}
                      <div className="tnum mt-3 text-xs text-ink-faint">
                        {formatCompact(b.clipCount)} clips · {formatCompact(b.totalViews)} views
                      </div>
                      {b.budgetCap && (
                        <div className="mt-2">
                          <ProgressBar pct={b.budgetUsedPct} />
                          <div className="tnum mt-1 text-xs sm:text-[11px] text-ink-faint">{b.budgetUsedPct}% of budget used</div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {shownBounties.length === 0 && <p className="py-8 text-center text-sm text-ink-faint">No bounties match.</p>}
              </Card>
            )}
          </div>

          {/* Side column: brand files + your money, kept in view while reading */}
          <aside className="space-y-6 lg:sticky lg:top-6">
            <CampaignResources campaign={campaign} locked={!joined} />

            <Card className="p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-ink">Your payouts</h3>
                <div className="flex gap-1.5" role="group" aria-label="Filter cycles by status">
                  {(["pending", "paid"] as const).map((t) => (
                    <button key={t} type="button" onClick={() => setCycleTab(t)} aria-pressed={cycleTab === t}
                      className={`rounded-full px-3 py-1.5 text-xs font-medium capitalize transition-colors duration-micro ${cycleTab === t ? "bg-ink text-paper" : "bg-ink/5 text-ink-soft hover:bg-ink/10"}`}>
                      {t} <span className="tnum">{t === "pending" ? pendingCycles.length : paidCycles.length}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                {(cycleTab === "pending" ? pendingCycles : paidCycles).map((c) => (
                  <div key={c.id} className="rounded-lg border border-line/10 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink">Cycle #{c.cycleNumber}</span>
                      <span className="tnum font-bold text-ink">{formatMoney(c.estimatedAmount)}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                      <span className="tnum text-xs text-ink-faint">{c.periodStart} → {c.periodEnd}</span>
                      <Badge tone={c.status === "paid" ? "success" : "warning"}>
                        {c.status === "paid" ? "Paid" : "In review"}
                      </Badge>
                    </div>
                  </div>
                ))}
                {(cycleTab === "pending" ? pendingCycles : paidCycles).length === 0 && (
                  <p className="py-4 text-center text-sm text-ink-faint">
                    {!cycles
                      ? "We couldn't load your payouts. Refresh the page to try again."
                      : cycleTab === "pending"
                        ? "No pending cycles yet."
                        : "No paid cycles yet."}
                  </p>
                )}
              </div>
            </Card>
          </aside>
        </div>

        {/* Your clips */}
        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h3 className="display text-lg">Your clips{clipCount !== null && ` (${clipCount})`}</h3>
            <Button variant="outline" onClick={() => setShowUpload(true)} disabled={!joined}>Upload new clip</Button>
          </div>
          {clipTable}
        </div>
      </div>

      {showUpload && <UploadClipDialog campaignId={campaign.id} campaignName={campaign.name} onClose={closeUpload} />}
    </>
  );
}
