"use client";

import { useState, type ReactNode } from "react";
import { ArrowLeft, Check, Link2, Upload } from "lucide-react";
import Header from "@/components/Header";
import UploadClipDialog from "@/components/UploadClipDialog";
import { Button } from "@/components/ui";
import WarmLink from "@/components/WarmLink";
import { call } from "@/lib/action-result";
import type { CampaignPhase } from "@/lib/campaign-brief";
import type { EligibilityCheck } from "@/lib/campaign-eligibility";
import { joinCampaign } from "@/lib/eligibility";
import { formatTight } from "@/lib/format";

const DOT: Record<CampaignPhase, string> = {
  active: "bg-status-success",
  paused: "bg-status-warning",
  private: "bg-status-warning",
  pending: "bg-status-warning",
  ended: "bg-ink-faint",
};

function statusText(phase: CampaignPhase, joined: boolean, blocked: boolean): string {
  if (phase === "ended") return "Ended. No new clips";
  if (phase === "active") return joined ? "Active, you’re in" : blocked ? "You can’t join yet" : "Active, open to join";
  const word = phase === "paused" ? "Paused" : "Private";
  return joined ? `${word}, you’re in` : word;
}

/** "You need 5K followers to join. Your biggest verified account has 2.1K." */
function Blocked({ check: { missing, reason } }: { check: EligibilityCheck }) {
  const followers = missing?.metric === "followers";
  return (
    <p role="status" className="rounded-card border border-status-warning/25 bg-status-warning/10 px-4 py-3 text-sm text-ink">
      {missing
        ? `You need ${formatTight(missing.need)} ${followers ? "followers" : "average views"} to join. ${
            followers ? "Your biggest verified account has" : "Your approved clips average"
          } ${formatTight(missing.have)}.`
        : (reason ?? "You don’t meet this campaign’s requirements.")}{" "}
      {followers && (
        <WarmLink href="/dashboard/accounts" className="font-semibold underline underline-offset-2">
          Verify an account
        </WarmLink>
      )}
    </p>
  );
}

/**
 * The campaign page's frame: title, status, and the one button that matters
 * (Join, then Upload clips), always in reach. The server renders everything
 * else, so a visitor who hasn't joined is never sent what is locked.
 */
export default function CampaignDetail({
  campaign,
  eligibility,
  openUpload,
  children,
}: {
  campaign: { id: string; name: string; phase: CampaignPhase; joined: boolean };
  /** Null when they joined, can't join now, or it couldn't be checked: Join then gives the answer. */
  eligibility: EligibilityCheck | null;
  /** Opened by Upload clips on the dashboard (?upload=1). */
  openUpload: boolean;
  children: ReactNode;
}) {
  const { id, name, phase, joined } = campaign;
  const open = phase === "active";
  const blocked = eligibility?.eligible === false;
  const [showUpload, setShowUpload] = useState(openUpload && joined && open);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean | null>(null);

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

  async function copyLink() {
    const url = window.location.origin + window.location.pathname;
    setCopied(await navigator.clipboard.writeText(url).then(() => true, () => false));
    window.setTimeout(() => setCopied(null), 2000);
  }

  // One per place it shows: in the header on computers, pinned to the bottom on phones.
  const mainButton = (className = "") =>
    joined ? (
      <Button className={`inline-flex items-center justify-center gap-2 ${className}`} onClick={() => setShowUpload(true)} disabled={!open}>
        <Upload size={15} aria-hidden /> Upload clips
      </Button>
    ) : open ? (
      <Button className={className} onClick={handleJoin} disabled={joining || blocked}>
        {joining ? "Joining…" : "Join campaign"}
      </Button>
    ) : null;
  const copyButton = (
    <Button variant="outline" className="inline-flex items-center justify-center gap-2" onClick={copyLink}>
      {copied ? <Check size={15} aria-hidden /> : <Link2 size={15} aria-hidden />}
      <span aria-live="polite">{copied === null ? "Copy link" : copied ? "Copied" : "Couldn’t copy"}</span>
    </Button>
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
        {joinError && (
          <p role="alert" className="rounded-card border border-status-error/25 bg-status-error/10 px-4 py-3 text-sm text-status-error">
            {joinError}
          </p>
        )}
        {phase === "paused" && (
          <p role="status" className="rounded-card border border-status-warning/25 bg-status-warning/10 px-4 py-3 text-sm text-ink-soft">
            <strong className="text-ink">Paused. Not taking clips right now.</strong>
            {joined && " Your clips stay here. You can upload again if the brand restarts it."}
          </p>
        )}
        {phase === "ended" && joined && (
          <p role="status" className="rounded-card border border-line/15 px-4 py-3 text-sm text-ink-soft">
            This campaign has ended. Your clips and payouts stay here.
          </p>
        )}
        {children}
      </div>
      {open && (
        <div className="sticky bottom-0 z-20 flex border-t border-line/10 bg-paper px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-8 lg:hidden">
          {mainButton("flex-1")}
        </div>
      )}
      {showUpload && <UploadClipDialog campaignId={id} campaignName={name} onClose={closeUpload} />}
    </>
  );
}
