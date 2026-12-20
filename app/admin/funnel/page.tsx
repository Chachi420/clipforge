import { redirect } from "next/navigation";
import { adminDb } from "@/lib/admin-db";
import { isAdminUser } from "@/lib/admin";
import { getSessionUser } from "@/lib/auth";
import { FUNNEL_STEPS, buildFunnel, stepRate } from "@/lib/funnel";
import { Card, EmptyState } from "@/components/ui";

export const dynamic = "force-dynamic";

const DAYS = 30;
// ponytail: plain row reads capped at 5,000 per table; move to SQL counts if a month's sign-ups get near that.
const MAX_ROWS = 5000;

type Ids = { user_id: string | null }[];

async function loadFunnel() {
  const db = adminDb();
  const since = new Date(Date.now() - DAYS * 86_400_000).toISOString();
  // Every step happens after sign-up, so reading each table from the same
  // date finds everything the cohort did.
  const [cohort, joined, clipped, paid, signIns] = await Promise.all([
    db.from("profiles").select("id").eq("role", "clipper").gte("created_at", since).limit(MAX_ROWS),
    db.from("campaign_members").select("user_id").gte("joined_at", since).limit(MAX_ROWS),
    db.from("clips").select("user_id").gte("submitted_at", since).limit(MAX_ROWS),
    db.from("payouts").select("user_id").gte("created_at", since).limit(MAX_ROWS),
    db.from("app_events").select("user_id, detail, created_at").eq("flow", "sign_in").eq("kind", "ok")
      .gte("created_at", since).not("user_id", "is", null).order("created_at", { ascending: true }).limit(MAX_ROWS),
  ]);
  const failed = [cohort, joined, clipped, paid, signIns].find((r) => r.error);
  if (failed?.error) throw new Error(failed.error.message);

  const ids = (rows: Ids | null) => new Set((rows ?? []).flatMap((r) => (r.user_id ? [r.user_id] : [])));
  // First sign-in wins: that's the visit the person came in on.
  const sourceOf = new Map<string, string>();
  for (const e of (signIns.data ?? []) as { user_id: string; detail: string | null }[]) {
    const source = e.detail?.split(" from ")[1];
    if (source && !sourceOf.has(e.user_id)) sourceOf.set(e.user_id, source);
  }
  const people = (cohort.data ?? []).map((p) => p.id as string);
  const capped = [cohort, joined, clipped, paid].some((r) => (r.data?.length ?? 0) >= MAX_ROWS);
  return { rows: buildFunnel(people, [ids(joined.data), ids(clipped.data), ids(paid.data)], sourceOf), capped };
}

export default async function AdminFunnelPage() {
  if (!isAdminUser(await getSessionUser())) redirect("/dashboard");

  let result: Awaited<ReturnType<typeof loadFunnel>> | null = null;
  try {
    result = await loadFunnel();
  } catch (e) {
    console.error("[funnel] read failed:", (e as Error).message);
  }

  return (
    <div className="space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      <div>
        <h1 className="display text-3xl">Funnel</h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-soft">
          Clippers who signed up in the last {DAYS} days, and how many of them went on to each step. Percentages are of the
          step before. Source is where the person first arrived from (utm_source, else the referring site); &ldquo;unknown&rdquo;
          means they signed in before sources were recorded.
        </p>
      </div>

      {!result ? (
        <EmptyState title="Couldn't load the funnel" body="One of the reads failed. The reason is in the Vercel log under [funnel]." />
      ) : result.rows[0].counts[0] === 0 ? (
        <EmptyState title="No sign-ups yet" body={`No clipper has signed up in the last ${DAYS} days.`} />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-line/10 bg-ink/[0.03] text-xs uppercase tracking-wider text-ink-faint">
                  <th className="px-4 py-3">Source</th>
                  {FUNNEL_STEPS.map((s) => (
                    <th key={s} className="px-4 py-3">{s}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line/10">
                {result.rows.map((r) => (
                  <tr key={r.source} className={r.source === "All" ? "font-semibold text-ink" : "text-ink-soft"}>
                    <td className="px-4 py-3">{r.source}</td>
                    {r.counts.map((n, i) => (
                      <td key={FUNNEL_STEPS[i]} className="px-4 py-3">
                        {n}
                        {i > 0 && <span className="ml-1.5 text-xs text-ink-faint">{stepRate(r.counts, i)}</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.capped && (
            <p className="border-t border-line/10 px-4 py-3 text-xs text-ink-faint">
              One table hit the 5,000-row read limit, so later steps may be undercounted.
            </p>
          )}
        </Card>
      )}
    </div>
  );
}
