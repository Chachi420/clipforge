/** Which flows are broken right now, from recent app_events. Pure: see tests. */
import type { Flow, Kind } from "./flow-kind";

const HOUR = 3_600_000;
export const LOOKBACK_MS = 26 * HOUR; // longest window below

/** These never record a success that could clear a failure, so it expires instead. */
const NO_SUCCESS_RECORDED: Partial<Record<Flow, number>> = { apify: 2 * HOUR, discord_bot: 2 * HOUR };
/** A single page crash is worth a look at /admin/system, not an incident. */
const NOT_AN_INCIDENT: Flow[] = ["page_error"];

export type FlowRow = { flow: Flow; kind: Kind; detail: string | null; created_at: string };

/**
 * A flow is failing when its newest failure on our side has no success after
 * it. Kept per provider, so a working Google sign-in can't hide a broken
 * Discord one.
 */
export function failingFlows(rows: FlowRow[], now: number): string[] {
  // A successful sign-in's detail also says where the person came from
  // ("google from instagram"); only the provider part identifies the flow.
  const provider = (detail: string) => detail.split(" from ")[0];
  const key = (r: FlowRow) => (r.detail ? `${r.flow}:${provider(r.detail)}` : r.flow);
  const newest = (kind: Kind) => {
    const m = new Map<string, { at: number; flow: Flow }>();
    for (const r of rows) {
      const at = Date.parse(r.created_at);
      if (r.kind === kind && at > (m.get(key(r))?.at ?? 0)) m.set(key(r), { at, flow: r.flow });
    }
    return m;
  };
  const ok = newest("ok");
  return [...newest("system")]
    .filter(([k, f]) => !NOT_AN_INCIDENT.includes(f.flow)
      && now - f.at <= (NO_SUCCESS_RECORDED[f.flow] ?? LOOKBACK_MS)
      && f.at > (ok.get(k)?.at ?? 0))
    .map(([k]) => k)
    .sort();
}
