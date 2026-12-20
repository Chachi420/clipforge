/**
 * Column sorting for the admin tables. Plain module (no React) so tests/ can
 * load it; the click-to-sort header is components/admin/SortableTable.tsx.
 */

export type SortDir = "asc" | "desc";
export type SortValue = string | number | null | undefined;
export type SortState<K extends string> = { key: K; dir: SortDir } | null;

/** "—" is what the admin tables show for a missing name, so it counts as empty too. */
const isEmpty = (v: SortValue) => v == null || v === "" || v === "—" || (typeof v === "number" && Number.isNaN(v));

const text = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** A new array sorted by one column. Empty values go last in both directions. */
export function sortRows<T>(rows: readonly T[], value: (row: T) => SortValue, dir: SortDir): T[] {
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((ra, rb) => {
    const a = value(ra);
    const b = value(rb);
    if (isEmpty(a) || isEmpty(b)) return Number(isEmpty(a)) - Number(isEmpty(b));
    const diff = typeof a === "number" && typeof b === "number" ? a - b : text.compare(String(a), String(b));
    return sign * diff;
  });
}

/**
 * The sort after a click on column `key`. `sample` is the first non-empty
 * value in that column (a number, a string, or undefined if the column is empty).
 */
export function nextSort<K extends string>(current: SortState<K>, key: K, sample: SortValue): SortState<K> {
  if (current?.key === key) return { key, dir: current.dir === "asc" ? "desc" : "asc" };
  return { key, dir: firstDir(sample) };
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}/;

/** First click: numbers and dates biggest/newest first, text A to Z. */
export function firstDir(sample: SortValue): SortDir {
  if (typeof sample === "number") return "desc";
  if (typeof sample === "string" && ISO_DATE.test(sample)) return "desc";
  return "asc";
}
