import { Suspense } from "react";
import { ClipTable } from "@/components/ClipTable";
import { Card, Skeleton } from "@/components/ui";
import { getOwed } from "@/lib/clipper-money";
import { withEarned } from "@/lib/payout-request";
import type { Clip } from "@/lib/types";

type Props = { clips: Clip[]; openId?: string | null };

/** Shown instead of an empty table when the clips couldn't be read. */
export function ClipsUnavailable() {
  return <p className="text-sm text-ink-soft">We couldn&apos;t load your clips. Refresh the page to try again.</p>;
}

async function Priced({ clips, openId }: Props) {
  return <ClipTable clips={withEarned(clips, await getOwed())} initialOpenId={openId} />;
}

/** The clip table with what each clip earned. Pricing reads the view history,
 *  so the table streams in after the page. The placeholder is not a live
 *  table: swapping one for another would drop filters and an open clip. */
export default function EarnedClipTable({ clips, openId }: { clips: Clip[] | null; openId?: string | null }) {
  if (!clips) return <ClipsUnavailable />;
  return (
    <Suspense
      fallback={
        <Card className="p-4">
          <Skeleton lines={6} />
        </Card>
      }
    >
      <Priced clips={clips} openId={openId} />
    </Suspense>
  );
}
