import { notFound } from "next/navigation";
import CampaignDetail from "@/components/CampaignDetail";
import { getBounties, getCampaign, getUserClips, getUserPayouts, isLive } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export default async function CampaignRoute({
  params,
  searchParams,
}: {
  params: { slug: string };
  /** ?joined=1 comes from the overlay's join redirect: show the welcome card once. */
  searchParams: { joined?: string };
}) {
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
  return (
    <CampaignDetail
      campaign={campaign}
      bounties={bounties}
      clips={clips}
      cycles={cycles}
      // Only for a real member, so a hand-typed ?joined=1 shows nothing.
      justJoined={searchParams.joined === "1" && !!campaign.isJoined}
    />
  );
}
