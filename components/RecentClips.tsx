import { Suspense } from "react";
import Link from "next/link";
import { Badge, Card } from "@/components/ui";
import { getOwed } from "@/lib/clipper-money";
import { APPROVED_STATUSES, CLIP_STATUS } from "@/lib/clip-status";
import { formatCompact, formatMoneyExact } from "@/lib/format";
import { withEarned } from "@/lib/payout-request";
import { PLATFORM_LABELS, type Clip } from "@/lib/types";

const COLUMNS = "md:grid-cols-[minmax(0,2fr)_1fr_1fr_1.1fr_0.9fr]";

/** Streams in on its own: the rows don't wait for the balance to be priced. */
async function Earned({ clip }: { clip: Clip }) {
  const [{ earned }] = withEarned([clip], await getOwed());
  return <>{earned === null ? "—" : formatMoneyExact(earned)}</>;
}

/** Newest clips, one row each; a row opens that clip on the Clips page. */
export default function RecentClips({
  clips,
  campaignNames,
}: {
  clips: Clip[];
  campaignNames: Map<string, string>;
}) {
  return (
    <Card className="overflow-hidden">
      <div aria-hidden className={`hidden gap-4 border-b border-line/10 px-5 py-3 text-xs text-ink-faint md:grid ${COLUMNS}`}>
        <span>Account</span>
        <span>Platform</span>
        <span>Status</span>
        <span className="text-right">Views</span>
        <span className="text-right">Earned</span>
      </div>
      <ul className="divide-y divide-line/10">
        {clips.map((clip) => {
          const status = CLIP_STATUS[clip.trackingStatus];
          const counted = APPROVED_STATUSES.includes(clip.trackingStatus);
          return (
            <li key={clip.id}>
              <Link
                href={`/dashboard/clips?clip=${clip.id}`}
                prefetch={false}
                className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3.5 text-sm transition-colors hover:bg-ink/[0.03] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink md:px-5 ${COLUMNS}`}
              >
                <span className="row-span-2 min-w-0 md:row-span-1">
                  <span className="block truncate font-semibold text-ink">
                    {clip.accountHandle || `${PLATFORM_LABELS[clip.platform]} clip`}
                  </span>
                  <span className="block truncate text-ink-faint">
                    {campaignNames.get(clip.campaignId) ?? PLATFORM_LABELS[clip.platform]}
                  </span>
                </span>
                <span className="hidden text-ink-soft md:block">{PLATFORM_LABELS[clip.platform]}</span>
                <span className="justify-self-end md:justify-self-start">
                  <Badge tone={status.tone}>{status.label}</Badge>
                </span>
                <span className="tnum justify-self-end text-ink-soft">
                  {counted ? (
                    <>
                      {formatCompact(clip.views)}
                      <span className="md:sr-only"> views</span>
                    </>
                  ) : (
                    "Not counted yet"
                  )}
                </span>
                <span className="tnum hidden justify-self-end font-semibold text-ink md:block">
                  <span className="sr-only">Earned </span>
                  <Suspense fallback={<span className="text-ink-faint">…</span>}>
                    <Earned clip={clip} />
                  </Suspense>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
