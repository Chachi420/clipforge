/**
 * Max paid views per post: the most views one post is paid for (migration 044).
 * Brands type it as "1M" or "200K"; clippers read it back the same way.
 * No framework imports, so tests/ can load it.
 */

/** What new campaigns start with. */
export const DEFAULT_MAX_PAID_VIEWS = 2_000_000;

/** Below this a cap would pay almost nothing; the database checks the same. */
export const MIN_MAX_PAID_VIEWS = 1_000;

const SUFFIX: Record<string, number> = { k: 1_000, m: 1_000_000, b: 1_000_000_000 };

/** "1M", "200k", "1.5m", "2,000,000" or "750000" as a whole number; null when it is none of those. */
export function parseViewCount(text: string): number | null {
  const m = /^(\d+(?:\.\d+)?)([kmb])?$/i.exec(text.replace(/[,\s]/g, ""));
  if (!m) return null;
  const n = Math.round(Number(m[1]) * (m[2] ? SUFFIX[m[2].toLowerCase()] : 1));
  return Number.isSafeInteger(n) ? n : null;
}

/** The short form with nothing lost: 2M, 200K, 1.5M, else the full number. */
export function formatViewCap(n: number): string {
  if (n >= 1_000_000 && n % 100_000 === 0) return `${n / 1_000_000}M`;
  if (n < 1_000_000 && n % 1_000 === 0) return `${n / 1_000}K`;
  return n.toLocaleString("en-US");
}

/** A cap a brand typed (or a number), checked: throws a message fit to show. */
export function cleanViewCap(value: string | number, minViewsPerPost: number): number {
  const n = typeof value === "number" ? Math.floor(value) : parseViewCount(value);
  if (n === null || !Number.isFinite(n)) throw new Error("Write the max paid views like 1M or 200K.");
  if (n < MIN_MAX_PAID_VIEWS) throw new Error(`Max paid views must be at least ${MIN_MAX_PAID_VIEWS.toLocaleString("en-US")}.`);
  if (n < minViewsPerPost) throw new Error("Max paid views can't be below the minimum views per post.");
  return n;
}

/** A cap from the database, or null when it isn't a usable one. */
export function usableCap(value: unknown): number | null {
  const n = Number(value);
  return value != null && Number.isFinite(n) && n >= 1 ? Math.floor(n) : null;
}

/** What a campaign may carry about its cap: clippers see it only after joining,
 *  so it is dropped here, on the server, before any page or client prop is built. */
export function capForViewer(cap: unknown, isJoined: boolean): number | null {
  return isJoined ? usableCap(cap) : null;
}
