import Link from "next/link";
import { ArrowUpRight, Download } from "lucide-react";
import { Card, NightCard, Stat } from "@/components/ui";
import { getAdminOverview } from "@/lib/admin-actions";
import { formatMoney } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AdminHome() {
  const o = await getAdminOverview();

  const queues = [
    { label: "Clips", desc: `${o.pendingClipReviews} awaiting review`, href: "/admin/clips" },
    { label: "Campaigns", desc: `${o.pendingCampaigns} briefs awaiting approval`, href: "/admin/campaigns" },
    { label: "Verifications", desc: `${o.pendingVerifications} accounts awaiting review`, href: "/admin/verifications" },
    { label: "Payouts", desc: `${o.pendingPayouts} awaiting review`, href: "/admin/payouts" },
    { label: "Clippers", desc: `${o.clippers} on the platform`, href: "/admin/clippers" },
    { label: "Brands", desc: `${o.brands} on the platform`, href: "/admin/brands" },
    { label: "Users", desc: "Roles and access", href: "/admin/users" },
    { label: "Billing", desc: "Record brand top-ups", href: "/admin/billing" },
    { label: "Activity", desc: "Admin decision log", href: "/admin/audit" },
    { label: "Funnel", desc: "Sign-up to first clip, by source", href: "/admin/funnel" },
    { label: "System", desc: "Failed sign-ins, links, uploads", href: "/admin/system" },
  ];

  return (
    <div className="space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      <NightCard className="p-6 sm:p-8">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-white">Overview</h1>
            <p className="mt-1 text-sm text-white/50">
              Review queues and platform totals. Actions here affect real user data.
            </p>
          </div>
          {/* Plain <a> (not Link) so the browser downloads the file. */}
          <a
            href="/admin/export"
            className="glass-btn-primary glass-light min-h-[44px] shrink-0 self-start px-5 py-2.5 text-sm"
            title="Download every registered clipper and client as an Excel workbook (no payout details)"
          >
            <Download size={16} aria-hidden /> Export to Excel
          </a>
        </div>
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
          <Stat
            dark
            label="Clips awaiting review"
            value={String(o.pendingClipReviews)}
            sub="Approve to start tracking"
          />
          <Stat
            dark
            label="Campaigns awaiting approval"
            value={String(o.pendingCampaigns)}
            sub={`${o.liveCampaigns} live now`}
          />
          <Stat
            dark
            label="Payouts awaiting review"
            value={String(o.pendingPayouts)}
            sub={`${formatMoney(o.pendingPayoutAmount)} total`}
          />
          <Stat
            dark
            label="Pending verifications"
            value={String(o.pendingVerifications)}
            sub="Accounts awaiting review"
          />
          <Stat dark label="Clippers" value={String(o.clippers)} sub="Registered clippers" />
          <Stat
            dark
            label="Active clippers"
            value={o.activeClippers == null ? "—" : String(o.activeClippers)}
            sub={`of ${o.clippers} · tracking clips on live campaigns`}
          />
          <Stat dark label="Brands" value={String(o.brands)} sub="On the platform" />
          <Stat dark label="Clips" value={String(o.clips)} sub="Approved only" />
          <Stat dark label="Total users" value={String(o.users)} sub="Registered profiles" />
          <Stat
            dark
            label="Flagged clips"
            value={String(o.flaggedClips)}
            sub="Paused, need review"
          />
          <Stat dark label="Live campaigns" value={String(o.liveCampaigns)} sub="Earning now" />
        </div>
      </NightCard>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {queues.map((q) => (
          <Link key={q.label} href={q.href}>
            <Card className="group flex items-center justify-between p-5 transition-colors hover:border-ink/30">
              <div>
                <div className="font-semibold text-ink">{q.label}</div>
                <div className="mt-0.5 text-sm text-ink-faint">{q.desc}</div>
              </div>
              <ArrowUpRight
                size={18}
                className="shrink-0 text-ink-faint transition-colors group-hover:text-ink"
              />
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
