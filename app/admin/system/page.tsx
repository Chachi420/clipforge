import { redirect } from "next/navigation";
import Link from "next/link";
import { adminDb } from "@/lib/admin-db";
import { isAdminUser } from "@/lib/admin";
import { getSessionUser } from "@/lib/auth";
import type { Flow, Kind } from "@/lib/flow-kind";
import { checkHealth } from "@/lib/system-health";
import { Badge, Card, EmptyState } from "@/components/ui";
import RefreshViewsButton from "@/components/admin/RefreshViewsButton";

export const dynamic = "force-dynamic";
// "Refresh views now" runs the full view scan inside this page's function.
export const maxDuration = 300;

const DAYS = 7;
const MAX_FAILURES = 500;

const FLOW_LABELS: Record<Flow, string> = {
  sign_in: "Sign in",
  discord_link: "Link Discord",
  join: "Join campaign",
  upload: "Upload clips",
  connect_account: "Add social account",
  verify_account: "Verify account",
  payout_request: "Request payout",
  apify: "Apify lookup",
  discord_bot: "Discord bot command",
  cron_scan: "Daily view scan",
  cron_limits: "Daily limit check",
  page_error: "Page crash",
};

type EventRow = {
  flow: Flow;
  kind: Kind;
  reason: string | null;
  detail: string | null;
  created_at: string;
  user_id: string | null;
  profiles: { display_name: string | null } | null;
};
type Group = EventRow & { times: number; people: Map<string, string> };

/** Same flow + same reason = one line, newest first, with everyone affected. */
function groupFailures(rows: EventRow[]): Group[] {
  const groups = new Map<string, Group>();
  for (const r of rows) {
    const key = `${r.flow}|${r.detail}|${r.reason}`;
    const g = groups.get(key) ?? { ...r, times: 0, people: new Map<string, string>() };
    const people = new Map(g.people);
    if (r.user_id) people.set(r.user_id, r.profiles?.display_name || "Clipper");
    groups.set(key, { ...g, times: g.times + 1, people });
  }
  return [...groups.values()].sort((a, b) => Number(b.kind === "system") - Number(a.kind === "system"));
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) + " IST";

export default async function AdminSystemPage() {
  if (!isAdminUser(await getSessionUser())) redirect("/dashboard");

  const [checks, { data, error }] = await Promise.all([
    checkHealth(),
    adminDb()
      .from("app_events")
      .select("flow, kind, reason, detail, created_at, user_id, profiles(display_name)")
      .neq("kind", "ok")
      .gte("created_at", new Date(Date.now() - DAYS * 86_400_000).toISOString())
      .order("created_at", { ascending: false })
      .limit(MAX_FAILURES),
  ]);
  if (error) console.error("[system] events failed:", error.message);
  const groups = groupFailures((data ?? []) as unknown as EventRow[]);

  return (
    <div className="space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      <div>
        <h1 className="display text-3xl">System</h1>
        <p className="mt-1 text-sm text-ink-soft">
          What failed for clippers in the last {DAYS} days. &ldquo;Our side&rdquo; needs a fix from us; &ldquo;Clipper&rdquo; means they
          were told what to change, and may need help.
        </p>
      </div>

      <RefreshViewsButton />

      <div className="flex flex-wrap gap-2">
        {checks.map((c) => (
          <Badge key={c.name} tone={c.ok ? "success" : "error"}>
            {c.name.replace(/_/g, " ")}: {c.ok ? "ok" : `failing${c.note ? ` (${c.note})` : ""}`}
          </Badge>
        ))}
      </div>

      {error ? (
        <EmptyState title="Couldn't load failures" body="The event log didn't answer. If this is a new deploy, run migration 037." />
      ) : groups.length === 0 ? (
        <EmptyState title="No failures" body={`Nothing has failed in the last ${DAYS} days.`} />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-line/10 bg-ink/[0.03] text-xs sm:text-[11px] uppercase tracking-wider text-ink-faint">
                  <th className="px-4 py-3">Last seen</th>
                  <th className="px-4 py-3">Step</th>
                  <th className="px-4 py-3">Whose side</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Times</th>
                  <th className="px-4 py-3">Who</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/10">
                {groups.map((g) => (
                  <tr key={`${g.flow}|${g.detail}|${g.reason}`} className="align-top transition hover:bg-ink/[0.03]">
                    <td className="whitespace-nowrap px-4 py-3 text-ink-soft">{when(g.created_at)}</td>
                    <td className="px-4 py-3 text-ink">
                      {FLOW_LABELS[g.flow] ?? g.flow}
                      {g.detail && <div className="text-xs text-ink-faint">{g.detail}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={g.kind === "system" ? "error" : "warning"}>{g.kind === "system" ? "Our side" : "Clipper"}</Badge>
                    </td>
                    <td className="max-w-md break-words px-4 py-3 text-ink">{g.reason}</td>
                    <td className="px-4 py-3 text-ink-soft">{g.times}</td>
                    <td className="px-4 py-3">
                      {g.people.size === 0 ? (
                        <span className="text-ink-faint">Unknown</span>
                      ) : (
                        [...g.people].slice(0, 5).map(([id, name]) => (
                          <Link key={id} href={`/admin/clippers/${id}`} className="block font-medium text-ink underline-offset-2 hover:underline">
                            {name}
                          </Link>
                        ))
                      )}
                      {g.people.size > 5 && <span className="text-xs text-ink-faint">and {g.people.size - 5} more</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
