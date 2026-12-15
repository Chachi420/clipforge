export function formatCompact(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return `${n}`;
}

/** The same without a pointless ".0": 100K, 1.5M. */
export const formatTight = (n: number) => formatCompact(n).replace(/\.0([KMB])$/, "$1");

/** For a count beside the target it hasn't reached: rounds down, so 99,960 of
 *  100K never reads "100K of 100K". */
export function formatShort(n: number): string {
  const step = n >= 1_000_000 ? 100_000 : n >= 1_000 ? 100 : 1;
  return formatTight(Math.floor(n / step) * step);
}

const dollars = (n: number, cents: 0 | 2) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: cents, maximumFractionDigits: cents })}`;

/** $10, $1,250, $25.40: cents in full or not at all. */
export function formatMoney(n: number): string {
  return dollars(n, Math.round(n * 100) % 100 === 0 ? 0 : 2);
}

/** $10.00, $0.00: for balances and columns of amounts. */
export function formatMoneyExact(n: number): string {
  return dollars(n, 2);
}
