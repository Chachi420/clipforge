import Header from "@/components/Header";
import ClipAccounts from "@/components/ClipAccounts";
import EarnedClipTable from "@/components/EarnedClipTable";
import { Card, NightCard, Stat } from "@/components/ui";
import { readUserClips, readUserSocialAccounts } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { getOwed } from "@/lib/clipper-money";
import { formatCompact } from "@/lib/format";
import type { Clip } from "@/lib/types";

export default async function ClipsPage({ searchParams }: { searchParams: { clip?: string | string[] } }) {
  const user = await getSessionUser().catch(() => null);
  void getOwed(); // The table prices its clips with this; start it now.
  const [clips, accounts] = await Promise.all([
    readUserClips(user?.id ?? ""),
    readUserSocialAccounts(user?.id ?? ""),
  ]);
  const openClip = typeof searchParams.clip === "string" ? searchParams.clip : null;
  // A dash when the clips couldn't be read: zero would look like lost work.
  const total = (of: (c: Clip) => number) => (clips ? formatCompact(clips.reduce((s, c) => s + of(c), 0)) : "—");

  return (
    <>
      <Header title="Clips" subtitle="Your clips and the accounts you post from" />
      <div className="space-y-6 px-4 py-6 sm:px-8 sm:py-8">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <NightCard className="p-5">
            <Stat dark label="Total views" value={total((c) => c.views)} sub="Across all platforms" />
          </NightCard>
          <Card className="p-5">
            <Stat label="Total clips" value={total(() => 1)} sub="All your content" />
          </Card>
          <Card className="p-5">
            <Stat label="Engagement" value={total((c) => c.likes + c.comments)} sub="Likes + comments" />
          </Card>
        </div>
        <div>
          <h2 className="display mb-4 text-lg">Your clips</h2>
          <EarnedClipTable clips={clips} openId={openClip} />
        </div>
        <ClipAccounts accounts={accounts} />
      </div>
    </>
  );
}
