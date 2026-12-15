"use client";

import { useState } from "react";
import ExpandableText from "@/components/ExpandableText";
import { Badge, Card, ProgressBar, inputCls } from "@/components/ui";
import { formatCompact, formatMoney } from "@/lib/format";
import type { Bounty } from "@/lib/types";

const SEARCH_FROM = 4;

/** The campaign's special rates; null when they couldn't be read. */
export default function CampaignBounties({ bounties }: { bounties: Bounty[] | null }) {
  const [query, setQuery] = useState("");
  if (bounties?.length === 0) return null;
  const words = query.trim().toLowerCase();
  const shown = (bounties ?? []).filter((b) => `${b.name} ${b.requirements ?? ""}`.toLowerCase().includes(words));
  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="display text-xl">Bounties</h2>
        {(bounties?.length ?? 0) >= SEARCH_FROM && (
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search bounties"
            aria-label="Search bounties"
            className={`${inputCls} sm:max-w-xs`}
          />
        )}
      </div>
      {!bounties && <p className="mt-2 text-sm text-ink-soft">We couldn&apos;t load the bounties. Refresh the page to try again.</p>}
      <ul className="mt-3 grid gap-3 md:grid-cols-2">
        {shown.map((b) => (
          <li key={b.id} className="rounded-lg border border-line/10 p-4 text-sm text-ink-soft">
            <div className="flex items-start justify-between gap-2">
              <span className="text-base font-semibold text-ink">{b.name}</span>
              <Badge tone={b.isActive ? "success" : "default"}>{b.isActive ? "Active" : "Ended"}</Badge>
            </div>
            <div className="tnum mt-1 font-semibold text-ink">{formatMoney(b.ratePer100k)} per 100K views</div>
            {b.requirements && (
              <div className="mt-2">
                <ExpandableText text={b.requirements} more="Read all" lines={3} />
              </div>
            )}
            {(b.clipCount > 0 || b.totalViews > 0) && (
              <div className="tnum mt-2">{formatCompact(b.clipCount)} clips, {formatCompact(b.totalViews)} views</div>
            )}
            {b.budgetCap ? (
              <div className="mt-2">
                <ProgressBar pct={b.budgetUsedPct} label={`Budget used: ${b.name}`} />
                <div className="tnum mt-1">{b.budgetUsedPct}% of budget used</div>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {bounties && shown.length === 0 && <p className="py-4 text-center text-sm text-ink-soft">No bounties match.</p>}
    </Card>
  );
}
