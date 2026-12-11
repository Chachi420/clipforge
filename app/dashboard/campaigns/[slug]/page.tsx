import { notFound } from "next/navigation";
import CampaignDetail from "@/components/CampaignDetail";
import { getBounties, getCampaign, getUserClips, getUserPayouts, isLive } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

// The upload action (lib/actions.ts uploadClips) runs on this route and can
// wait up to 90 s per platform for Apify to read the posts' authors.
export const maxDuration = 300;

export default async function CampaignRoute({ params }: { params: { slug: string } }) {
  let userId: string | undefined;
  if (isLive()) {
    const user = await getSessionUser();
    userId = user?.id;
  }
  const campaign = await getCampaign(params.slug, userId);
  if (!campaign) notFound();
  const [bounties, clips, payouts] = await Promise.all([
    getBounties(campaign.id),
    userId ? getUserClips(userId, campaign.id) : [],
    userId ? getUserPayouts(userId) : [],
  ]);
  const cycles = payouts.filter((p) => p.campaignId === campaign.id);
  return <CampaignDetail campaign={campaign} bounties={bounties} clips={clips} cycles={cycles} />;
}
