import { cookies } from "next/headers";
import CampaignsExplorer from "@/components/CampaignsExplorer";
import { readCampaigns } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { BANNER_COOKIE } from "@/lib/content";

export default async function CampaignsRoute() {
  const user = await getSessionUser().catch(() => null);
  const campaigns = await readCampaigns(user?.id);
  return <CampaignsExplorer initial={campaigns} showBanner={!cookies().has(BANNER_COOKIE)} />;
}
