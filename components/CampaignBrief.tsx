import { Lock } from "lucide-react";
import { ResourceList } from "@/components/CampaignResources";
import CopyButton from "@/components/CopyButton";
import ExpandableText from "@/components/ExpandableText";
import { Card } from "@/components/ui";
import { briefRows, joinRows, phaseOf, rulesOf, type BriefRow } from "@/lib/campaign-brief";
import { formatCompact, formatMoney, formatTight } from "@/lib/format";
import { allCampaignLinks } from "@/lib/resource-links";
import type { Campaign } from "@/lib/types";

const day = (isoDate: string) =>
  new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** The four numbers that decide whether the campaign is worth it, each said once. */
export function CampaignFacts({ campaign: c }: { campaign: Campaign }) {
  const ended = phaseOf(c) === "ended";
  const facts = [
    { label: "Rate per 100K", value: formatMoney(c.ratePer100k), sub: "per 100K verified views" },
    {
      label: "Min views",
      value: formatCompact(c.minViewsPerPost),
      sub: c.minViewsTotal > 0 ? `per post, ${formatTight(c.minViewsTotal)} in total` : "per post",
    },
    c.budgetCap != null
      ? { label: "Budget", value: formatMoney(c.budgetCap), sub: c.ratioPreview ? `admin preview 1:${c.ratioPreview.ratio} (real ${formatMoney(c.ratioPreview.realCap)})` : "for the whole campaign" }
      : { label: "Budget", value: "Open", sub: "no cap set" },
    {
      label: "Time left",
      value: ended ? "Ended" : `${c.daysLeft} day${c.daysLeft === 1 ? "" : "s"}`,
      sub: `started ${day(c.startDate)}`,
    },
  ];
  return (
    <Card>
      <dl className="grid grid-cols-2 divide-line/10 lg:grid-cols-4 lg:divide-x">
        {facts.map((f, i) => (
          <div key={f.label} className={`border-line/10 p-4 sm:px-6 ${i % 2 ? "border-l lg:border-l-0" : ""} ${i > 1 ? "border-t lg:border-t-0" : ""}`}>
            <dt className="text-sm text-ink-soft">{f.label}</dt>
            <dd>
              <span className="tnum mt-1 block text-xl font-bold text-ink sm:text-2xl">{f.value}</span>
              <span className="mt-0.5 block text-xs text-ink-faint sm:text-sm">{f.sub}</span>
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function Rows({ rows }: { rows: BriefRow[] }) {
  return (
    <dl className="mt-2 divide-y divide-line/10">
      {rows.map((r) => (
        <div key={r.label} className="flex items-baseline gap-4 py-3">
          <dt className="w-24 shrink-0 text-sm text-ink-soft sm:w-36 sm:text-base">{r.label}</dt>
          <dd className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2 text-base font-medium text-ink">
            <span className="min-w-0 break-words">{r.value}</span>
            {r.copy && <CopyButton text={r.value} label={r.copy} />}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** What to make, then the rules. */
export function CampaignBrief({ campaign }: { campaign: Campaign }) {
  const rules = rulesOf(campaign.rules);
  return (
    <>
      <Card className="p-5 sm:p-6">
        <h2 className="display text-xl">What to make</h2>
        <Rows rows={briefRows(campaign)} />
      </Card>
      {rules && (
        <Card className="p-5 sm:p-6">
          <h2 className="display text-xl">Rules</h2>
          <div className="mt-3 text-base leading-relaxed text-ink">
            {"list" in rules ? (
              <ol className="list-decimal space-y-2 pl-5">
                {rules.list.map((r, i) => (
                  <li key={i} className="break-words pl-1">{r}</li>
                ))}
              </ol>
            ) : (
              <ExpandableText text={rules.text} more="Read all rules" lines={12} />
            )}
          </div>
        </Card>
      )}
    </>
  );
}

/** In place of the brief until they join: what decides whether to, then the lock. */
export function LockedBrief({ campaign }: { campaign: Campaign }) {
  const phase = phaseOf(campaign);
  const files = allCampaignLinks(campaign).length;
  return (
    <>
      <Card className="p-5 sm:p-6">
        <h2 className="display text-xl">Before you join</h2>
        <Rows rows={joinRows(campaign)} />
      </Card>
      <section className="flex items-start gap-3.5 rounded-card border border-dashed border-line/25 p-5 sm:p-6">
        <Lock size={20} className="mt-0.5 shrink-0 text-ink-soft" aria-hidden />
        <div>
          <h2 className="font-semibold text-ink">
            {phase === "ended" ? "This campaign has ended, so you can’t join" : "The brief, rules and brand files open when you join"}
          </h2>
          <p className="mt-1 text-sm text-ink-soft">
            {phase === "ended" && "The brief, rules and brand files are only open to clippers who joined."}
            {phase === "active" && (
              <>
                {files > 0 && `${files} brand file${files === 1 ? " is" : "s are"} waiting. `}
                Joining is free, and you can read everything before you post.
              </>
            )}
            {phase === "paused" && "It isn’t taking new clippers right now."}
          </p>
        </div>
      </section>
    </>
  );
}

export function CampaignFiles({ campaign }: { campaign: Campaign }) {
  const links = allCampaignLinks(campaign);
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="display text-xl">Brand files</h2>
      {links.length > 0 ? (
        <ResourceList links={links} />
      ) : (
        <p className="mt-2 text-sm text-ink-soft">The brand hasn&apos;t shared any files.</p>
      )}
    </Card>
  );
}
