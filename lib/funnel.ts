/**
 * Clipper funnel for one sign-up cohort: of the clippers who signed up in a
 * window, how many joined a campaign, posted a clip, and asked for a payout.
 * Pure: the admin page fetches the rows, this counts them (see tests/funnel.test.ts).
 */

export const FUNNEL_STEPS = ["Signed up", "Joined a campaign", "Submitted a clip", "Requested a payout"] as const;

export type FunnelRow = { source: string; counts: number[] };

/** Where a visitor came from: utm_source, else the referring site, else "direct". */
export const SOURCE_COOKIE = "wd_src";
const SOURCE_PATTERN = /^[a-z0-9][a-z0-9._-]{0,39}$/;

/** Lower-cased and checked: the cookie is user-controlled. */
export function cleanSource(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim().toLowerCase().replace(/^www\./, "");
  return SOURCE_PATTERN.test(value) ? value : null;
}

/**
 * One row per source plus an "All" row first. `sourceOf` maps a user id to the
 * source saved at their first sign-in; people without one count as "unknown"
 * (signed up before sources were recorded, or the event aged out).
 */
export function buildFunnel(
  cohort: string[],
  steps: Set<string>[],
  sourceOf: Map<string, string>
): FunnelRow[] {
  const bySource = new Map<string, string[]>();
  for (const id of cohort) {
    const source = sourceOf.get(id) ?? "unknown";
    bySource.set(source, [...(bySource.get(source) ?? []), id]);
  }
  const count = (ids: string[]) => [ids.length, ...steps.map((done) => ids.filter((id) => done.has(id)).length)];
  const rows = [...bySource].map(([source, ids]) => ({ source, counts: count(ids) }));
  rows.sort((a, b) => b.counts[0] - a.counts[0]);
  return [{ source: "All", counts: count(cohort) }, ...rows];
}

/** "45%" of the previous step; "—" when the previous step is empty. */
export function stepRate(counts: number[], i: number): string {
  if (i === 0) return "";
  const prev = counts[i - 1];
  return prev === 0 ? "—" : `${Math.round((counts[i] / prev) * 100)}%`;
}
