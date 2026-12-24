"use client";

import { useState, type ReactNode } from "react";
import { ArrowLeft, Check, Link2, Upload } from "lucide-react";
import Header from "@/components/Header";
import UploadClipDialog from "@/components/UploadClipDialog";
import { useCopy } from "@/components/CopyButton";
import { Button } from "@/components/ui";
import WarmLink from "@/components/WarmLink";
import { call } from "@/lib/action-result";
import type { CampaignPhase } from "@/lib/campaign-brief";
import type { EligibilityCheck } from "@/lib/campaign-eligibility";
import { joinCampaign } from "@/lib/eligibility";
import { formatShort, formatTight } from "@/lib/format";

const DOT: Record<CampaignPhase, string> = {
  active: "bg-status-success",
  paused: "bg-status-warning",
  ended: "bg-ink-faint",
};

function statusText(phase: CampaignPhase, joined: boolean, blocked: boolean): string {
  if (phase === "ended") return "Ended. No new clips";
  if (phase === "active") return joined ? "Active, you’re in" : blocked ? "You can’t join yet" : "Active, open to join";
  return joined ? "Paused, you’re in" : "Paused";
}

const needsFollowers = (check: EligibilityCheck | null) => check?.missing?.metric === "followers";

/** "You need 5K followers to join. Your biggest verified account has 2.1K." */
function Blocked({ check }: { check: EligibilityCheck }) {
  const { missing, reason } = check;
  const followers = needsFollowers(check);
  return (
    <p role="status" className="rounded-card border border-status-warning/25 bg-status-warning/10 px-4 py-3 text-sm text-ink">
      {missing
        ? `You need ${formatTight(missing.need)} ${followers ? "followers" : "average views"} to join. ${
            followers ? "Your biggest verified account has" : "Your approved clips average"
          } ${formatShort(missing.have)}.`
        : (reason ?? "You don’t meet this campaign’s requirements.")}
    </p>
  );
}

/**
 * The campaign page's frame: title, status, and the one button that matters
 * (Join or what Join still needs, then Upload clips), always in reach. The server renders everything
 * else, so a visitor who hasn't joined is never sent what is locked.
 */
export default function CampaignDetail({
  campaign,
  eligibility,
  openUpload,
  children,
}: {
  /** randomiser: clippers submit from their held reel (ReelPanel on the page), so there is no Upload clips. */
  campaign: { id: string; name: string; phase: CampaignPhase; joined: boolean; randomiser?: boolean };
  /** Null when they joined, can't join now, or it couldn't be checked: Join then gives the answer. */
  eligibility: EligibilityCheck | null;
  /** Opened by Upload clips on the dashboard (?upload=1). */
  openUpload: boolean;
  children: ReactNode;
}) {
  const { id, name, phase, joined, randomiser = false } = campaign;
  // A joined clipper on a randomiser campaign acts in the reel panel, not here.
  const reelOnly = joined && randomiser;
  const open = phase === "active";
  const blocked = eligibility?.eligible === false;
  const [showUpload, setShowUpload] = useState(openUpload && joined && open && !reelOnly);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const { state: copied, copy } = useCopy();

  function closeUpload() {
    setShowUpload(false);
    // Drop ?upload=1 so a reload doesn't open the box again.
    if (openUpload) window.history.replaceState(null, "", window.location.pathname);
  }

  async function handleJoin() {
    setJoining(true);
    setJoinError(null);
    try {
      // The answer carries the joined page with it (revalidatePath).
      await call(joinCampaign(id));
    } catch (e: any) {
      setJoinError(e.message ?? "Could not join campaign.");
    } finally {
      setJoining(false);
    }
  }

  // One per place it shows: in the header on computers, pinned to the bottom on phones.
  const mainButton = (className = "") =>
    reelOnly ? null : joined ? (
      <Button className={`inline-flex items-center justify-center gap-2 ${className}`} onClick={() => setShowUpload(true)} disabled={!open}>
        <Upload size={15} aria-hidden /> Upload clips
      </Button>
    ) : open && needsFollowers(eligibility) ? (
      <WarmLink href="/dashboard/accounts" className={`glass-btn-primary inline-flex min-h-[44px] items-center justify-center px-5 py-2.5 text-sm font-semibold ${className}`}>
        Verify an account
      </WarmLink>
    ) : open ? (
      <Button className={className} onClick={handleJoin} disabled={joining || blocked}>
        {joining ? "Joining…" : "Join campaign"}
      </Button>
    ) : null;
  const copyButton = (
    <Button variant="outline" className="inline-flex items-center justify-center gap-2" onClick={() => copy(window.location.origin + window.location.pathname)}>
      {copied === "copied" ? <Check size={15} aria-hidden /> : <Link2 size={15} aria-hidden />}
      <span aria-live="polite">{copied === "idle" ? "Copy link" : copied === "copied" ? "Copied" : "Couldn’t copy"}</span>
    </Button>
  );

  // Beside the button that failed: under the pinned header, or in the phone bar.
  const joinFailed = joinError && (
    <p role="alert" className="rounded-card border border-status-error/25 bg-status-error/10 px-4 py-3 text-sm text-status-error">
      {joinError}
    </p>
  );

  return (
    <>
      <Header
        pinned
        title={name}
        subtitle={
          <span>
            <span aria-hidden className={`mr-2 inline-block h-2 w-2 rounded-full ${DOT[blocked && !joined ? "paused" : phase]}`} />
            {statusText(phase, joined, blocked)}
          </span>
        }
        action={
          <>
            {copyButton}
            {mainButton()}
          </>
        }
      />
      <div className="space-y-4 px-4 pb-6 pt-2 sm:px-8 lg:space-y-5 lg:pb-8">
        <div className="flex items-center justify-between gap-3">
          <WarmLink href="/dashboard/campaigns" className="inline-flex min-h-[44px] items-center gap-1.5 text-sm text-ink-soft hover:text-ink">
            <ArrowLeft size={16} aria-hidden /> Campaigns
          </WarmLink>
          <span className="lg:hidden">{copyButton}</span>
        </div>
        {blocked && !joined && <Blocked check={eligibility} />}
        {joinFailed && <div className="sticky top-28 z-20 hidden rounded-card bg-paper lg:block">{joinFailed}</div>}
        {phase === "paused" && (
          <p role="status" className="rounded-card border border-status-warning/25 bg-status-warning/10 px-4 py-3 text-sm text-ink-soft">
            <strong className="text-ink">Paused. Not taking clips right now.</strong>
            {joined && " Your clips stay here, but views since it stopped don’t count unless the brand restarts it."}
          </p>
        )}
        {phase === "ended" && joined && (
          <p role="status" className="rounded-card border border-line/15 px-4 py-3 text-sm text-ink-soft">
            This campaign has ended. Your clips and payouts stay here.
          </p>
        )}
        {children}
      </div>
      {open && !reelOnly && (
        <div className="sticky bottom-0 z-20 space-y-3 border-t border-line/10 bg-paper px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-8 lg:hidden">
          {joinFailed}
          {mainButton("w-full")}
        </div>
      )}
      {showUpload && <UploadClipDialog campaignId={id} campaignName={name} onClose={closeUpload} />}
    </>
  );
}
