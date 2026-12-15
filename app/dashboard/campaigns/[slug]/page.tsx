import { notFound } from "next/navigation";
import CampaignDetail from "@/components/CampaignDetail";
import EarnedClipTable from "@/components/EarnedClipTable";
import { getBounties, getCampaign, isLive, readUserClips, readUserPayouts } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { getOwed } from "@/lib/clipper-money";

// The upload action (lib/actions.ts uploadClips) runs on this route and can
// wait up to 90 s per platform for Apify to read the posts' authors.
export const maxDuration = 300;

export default async function CampaignRoute({
  params,
  searchParams,
}: {
  params: { slug: string };
  searchParams: { upload?: string | string[] };
}) {
  let userId: string | undefined;
  if (isLive()) {
    const user = await getSessionUser();
    userId = user?.id;
  }
  void getOwed(); // The clip table prices its clips with this; start it now.
  const campaign = await getCampaign(params.slug, userId);
  if (!campaign) notFound();
  const [bounties, clips, payouts] = await Promise.all([
    getBounties(campaign.id),
    userId ? readUserClips(userId, { campaignId: campaign.id }) : [],
    userId ? readUserPayouts(userId, campaign.id) : [],
  ]);
  return (
    <CampaignDetail
      campaign={campaign}
      bounties={bounties}
      clipCount={clips?.length ?? null}
      clipTable={<EarnedClipTable clips={clips} />}
      payouts={payouts && payouts.map(({ id, status, requestedAt, amount }) => ({ id, status, requestedAt, amount }))}
      openUpload={searchParams.upload === "1"}
    />
  );
}
