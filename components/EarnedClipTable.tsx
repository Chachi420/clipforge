import { Suspense } from "react";
import { ClipTable } from "@/components/ClipTable";
import { Card, Skeleton } from "@/components/ui";
import { getOwed } from "@/lib/clipper-money";
import { clipNotes } from "@/lib/campaign-brief";
import { withEarned } from "@/lib/payout-request";
import type { Campaign, Clip } from "@/lib/types";

/** `campaign`: the page is about this one, so each row says why it earned nothing. */
type Props = { clips: Clip[]; openId?: string | null; campaign?: Campaign };

/** Shown instead of an empty table when the clips couldn't be read. */
export function ClipsUnavailable() {
  return <p className="text-sm text-ink-soft">We couldn&apos;t load your clips. Refresh the page to try again.</p>;
}

async function Priced({ clips, openId, campaign }: Props) {
  const owed = await getOwed();
  const held = owed?.held.find((h) => h.campaignId === campaign?.id);
  return <ClipTable clips={withEarned(clips, owed)} initialOpenId={openId} notes={campaign && clipNotes(campaign, clips, held)} />;
}

/** The clip table with what each clip earned. Pricing reads the view history,
 *  so the table streams in after the page. The placeholder is not a live
 *  table: swapping one for another would drop filters and an open clip. */
export default function EarnedClipTable({ clips, ...rest }: Omit<Props, "clips"> & { clips: Clip[] | null }) {
  if (!clips) return <ClipsUnavailable />;
  return (
    <Suspense
      fallback={
        <Card className="p-4">
          <Skeleton lines={6} />
        </Card>
      }
    >
      <Priced clips={clips} {...rest} />
    </Suspense>
  );
}
