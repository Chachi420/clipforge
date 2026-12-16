import type { ReactNode } from "react";
import Header from "@/components/Header";
import ClipAccounts from "@/components/ClipAccounts";
import EarnedClipTable from "@/components/EarnedClipTable";
import UploadClipsButton from "@/components/UploadClipsButton";
import WarmLink from "@/components/WarmLink";
import { Card, SectionHead } from "@/components/ui";
import { getDashboardProfile } from "@/lib/dashboard-profile";
import { readCampaigns, readUserClips, readUserSocialAccounts } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { getOwed } from "@/lib/clipper-money";
import { clipsHeaderLine, flaggedNotice, parseStatuses, reviewIsLate, summarizeClips } from "@/lib/clips-overview";
import { formatCompact } from "@/lib/format";

const buttonCls = (primary: boolean) =>
  `${primary ? "glass-btn-primary" : "glass-btn"} inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap px-5 py-2.5 text-sm font-semibold`;

export default async function ClipsPage({ searchParams }: { searchParams: { clip?: string | string[]; status?: string | string[] } }) {
  const user = await getSessionUser().catch(() => null);
  const userId = user?.id ?? "";
  void getOwed(); // The table prices its clips with this; start it now.
  const [clips, accounts, campaigns, { discord }] = await Promise.all([
    readUserClips(userId),
    readUserSocialAccounts(userId),
    readCampaigns(user?.id),
    getDashboardProfile(user),
  ]);
  const now = Date.now();
  const openClip = typeof searchParams.clip === "string" ? searchParams.clip : null;
  const joinedActive = (campaigns ?? []).filter((c) => c.isJoined && c.status === "active");
  const discordReady = discord.linked && discord.inGuild;
  const summary = clips && clips.length > 0 ? summarizeClips(clips) : null;
  const flagged = clips ? flaggedNotice(clips) : null;

  // One next step: upload once a campaign is joined, otherwise find one to join.
  const nextStep: ReactNode =
    campaigns === null ? undefined : joinedActive.length > 0 ? (
      <UploadClipsButton campaigns={joinedActive.map((c) => ({ slug: c.slug, name: c.name }))} primary={discordReady} />
    ) : (
      <WarmLink href="/dashboard/campaigns" className={buttonCls(discordReady)}>Browse campaigns</WarmLink>
    );

  const headerLine = clipsHeaderLine(clips, now);
  const late = clips !== null && reviewIsLate(clips, now);
  const subtitle: ReactNode = late ? (
    <>
      A clip has waited over 24 hours for review.{" "}
      <WarmLink href="/dashboard/support" className="font-semibold text-ink underline underline-offset-2">Ask support</WarmLink>.
    </>
  ) : headerLine;

  return (
    <>
      <Header title="Clips" subtitle={subtitle} action={clips ? nextStep : undefined} />
      <div className="space-y-8 px-4 py-6 sm:px-8 sm:py-8">
        {flagged && (
          // A full load on purpose: the link points at this same page, and the
          // table only reads ?clip= and ?status= when it mounts.
          <a
            href={flagged.href}
            className="block rounded-card border border-status-error/30 bg-status-error/10 px-4 py-3 text-sm text-ink transition-colors hover:bg-status-error/15"
          >
            {flagged.count === 1 ? "1 clip is" : `${flagged.count} clips are`} flagged and not counted for pay.{" "}
            <span className="font-semibold underline underline-offset-2">See why</span>
          </a>
        )}

        {summary && (
          <Card className="grid grid-cols-3 divide-x divide-line/10" >
            {[
              ["Verified views", formatCompact(summary.countedViews)],
              ["Approved clips", formatCompact(summary.approved)],
              ["Likes and comments", formatCompact(summary.likesAndComments)],
            ].map(([label, value]) => (
              <div key={label} className="min-w-0 p-4 sm:p-5">
                <p className="text-xs text-ink-faint sm:text-sm">{label}</p>
                <p className="tnum mt-1 text-2xl font-bold text-ink sm:text-3xl">{value}</p>
              </div>
            ))}
          </Card>
        )}

        <section aria-labelledby="clips-heading">
          <SectionHead id="clips-heading" title="Your clips">
            {clips && clips.length > 0 && <p className="hidden text-sm text-ink-faint sm:block">Views are checked once a day</p>}
          </SectionHead>
          <EarnedClipTable
            clips={clips}
            openId={openClip}
            initialStatuses={parseStatuses(searchParams.status)}
            campaignNames={Object.fromEntries((campaigns ?? []).map((c) => [c.id, c.name]))}
            emptyAction={nextStep}
          />
        </section>

        <ClipAccounts accounts={accounts} />
      </div>
    </>
  );
}
