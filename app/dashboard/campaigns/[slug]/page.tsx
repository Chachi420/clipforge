import { formatViewCap } from "@/lib/view-cap";
import Link from "next/link";
import { notFound } from "next/navigation";
import CampaignBounties from "@/components/CampaignBounties";
import { CampaignBrief, CampaignFacts, CampaignFiles, LockedBrief } from "@/components/CampaignBrief";
import BudgetProgress from "@/components/BudgetProgress";
import CampaignDetail from "@/components/CampaignDetail";
import CampaignMoney from "@/components/CampaignMoney";
import EarnedClipTable from "@/components/EarnedClipTable";
import ReelPanel from "@/components/ReelPanel";
import { Card, HeadLink } from "@/components/ui";
import { getSessionUser } from "@/lib/auth";
import { phaseOf } from "@/lib/campaign-brief";
import { checkEligibility } from "@/lib/campaign-eligibility";
import { getOwed } from "@/lib/clipper-money";
import { getCampaign, isLive, readBounties, readUserClips, readUserPayouts } from "@/lib/db";
import { createClient } from "@/lib/supabase/server";
import { PLATFORM_LABELS, type Campaign } from "@/lib/types";

// The upload action (lib/actions.ts uploadClips) runs on this route and can
// wait up to 90 s per platform for Apify to read the posts' authors.
export const maxDuration = 300;

/** Whether Join would work. Null when there is nothing to check, or the check
 *  failed (it logged why): Join runs it again and says what went wrong. */
async function joinCheck(campaign: Campaign, userId: string | undefined) {
  if (!userId || campaign.isJoined || phaseOf(campaign) !== "active") return null;
  return checkEligibility(createClient(), campaign.id, userId).catch(() => null);
}

export default async function CampaignRoute({
  params,
  searchParams,
}: {
  params: { slug: string };
  searchParams: { upload?: string | string[] };
}) {
  const userId = isLive() ? (await getSessionUser())?.id : undefined;
  const campaign = await getCampaign(params.slug, userId);
  if (!campaign) notFound();
  const joined = Boolean(campaign.isJoined);
  if (joined) void getOwed(); // The clips and payouts are priced with this; start it now.
  // Demo mode has no user; its reads answer with sample rows.
  const [bounties, clips, payouts, eligibility] = await Promise.all([
    readBounties(campaign.id),
    readUserClips(userId ?? "", { campaignId: campaign.id }),
    readUserPayouts(userId ?? "", campaign.id),
    joinCheck(campaign, userId),
  ]);
  // Someone who never joined has no clips here, unless they were removed later.
  const hasHistory = joined || clips?.length !== 0 || payouts?.length !== 0;
  // Randomiser campaigns (#175): submissions come only from the clipper's held reel.
  const randomiser = Boolean(campaign.randomiserEnabled);

  return (
    <CampaignDetail
      campaign={{ id: campaign.id, name: campaign.name, phase: phaseOf(campaign), joined, randomiser }}
      eligibility={eligibility}
      openUpload={searchParams.upload === "1"}
    >
      <CampaignFacts campaign={campaign} />
      {joined && randomiser && phaseOf(campaign) === "active" && <ReelPanel campaignId={campaign.id} />}
      {campaign.budgetProgress && (
        <Card className="p-4 sm:px-6">
          <BudgetProgress campaign={campaign} />
        </Card>
      )}
      {/* Phones read brief, files, clips, payouts; the side column dissolves to allow it. */}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-3 lg:items-start lg:gap-5">
        <div className={`min-w-0 space-y-4 lg:space-y-5 ${hasHistory ? "lg:col-span-2" : "lg:col-span-3"}`}>
          {joined ? <CampaignBrief campaign={campaign} /> : <LockedBrief campaign={campaign} />}
          <CampaignBounties bounties={bounties} />
        </div>
        {hasHistory && (
          // Sticky stops at its parent's edge. This wrapper fills only the top
          // grid row, so the side cards never slide over "Your clips" below.
          <div className="contents min-w-0 lg:block lg:self-stretch">
            <aside className="contents lg:sticky lg:top-28 lg:block lg:space-y-5">
              {joined && <CampaignFiles campaign={campaign} />}
              <div className="order-2 lg:order-none">
                <CampaignMoney campaign={campaign} clips={clips} payouts={payouts} />
              </div>
            </aside>
          </div>
        )}
        {hasHistory && <YourClips campaign={campaign} clips={clips} />}
      </div>
    </CampaignDetail>
  );
}

function YourClips({ campaign, clips }: { campaign: Campaign; clips: Awaited<ReturnType<typeof readUserClips>> }) {
  const first = clips?.length === 0;
  return (
    <section aria-labelledby="clips-heading" className="order-1 min-w-0 lg:order-none lg:col-span-3">
      {/* The table brings its own card; the empty state needs one. */}
      <div className="mb-3 mt-2 flex items-baseline justify-between gap-4">
        <h2 id="clips-heading" className="display text-xl">
          Your clips{clips && clips.length > 0 && ` (${clips.length})`}
        </h2>
        {!first && <HeadLink href="/dashboard/clips">All my clips</HeadLink>}
      </div>
      {first ? (
        <Card className="p-5 sm:p-6">
          {phaseOf(campaign) === "active" && campaign.randomiserEnabled ? (
            <p className="text-sm text-ink-soft">Clips you post from your reels show up here.</p>
          ) : phaseOf(campaign) === "active" ? (
            <>
              <p className="font-semibold text-ink">Your first clip, in three steps</p>
              {/* Most joiners never post (Analytics, Dec 2026): spell out the path. */}
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-ink-soft">
                <li>Read the brief, and download any source files the brand added.</li>
                <li>
                  Post a clip on {campaign.platforms.map((p) => PLATFORM_LABELS[p]).join(" or ")} from your own account.
                  {campaign.minViewsPerPost > 0 && ` It earns once it passes ${campaign.minViewsPerPost.toLocaleString("en-US")} views.`}
                  {campaign.isJoined && campaign.maxPaidViewsPerClip ? ` Each post is paid for up to ${formatViewCap(campaign.maxPaidViewsPerClip)} views.` : ""}
                </li>
                <li>Upload its link here within 24 hours of posting. Older posts are refused. We review it within 24 hours.</li>
              </ol>
              <Link href="/docs/submit-a-clip" className="mt-3 inline-block text-sm font-semibold text-ink underline underline-offset-2">
                How submitting works
              </Link>
            </>
          ) : (
            <p className="text-sm text-ink-soft">You didn&apos;t upload any clips here.</p>
          )}
        </Card>
      ) : (
        <EarnedClipTable clips={clips} campaign={campaign} />
      )}
    </section>
  );
}
