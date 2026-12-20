"use client";
import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { nextSort, sortRows, type SortDir, type SortState, type SortValue } from "@/lib/table-sort";

/** How to read each sortable column from a row. Define it at module scope. */
export type SortColumns<T, K extends string> = Record<K, (row: T) => SortValue>;

/** Header props for one column: what SortTh needs. */
export interface SortProps {
  dir: SortDir | null;
  onSort: () => void;
}


/**
 * Click-to-sort for a table. Call it above any early return. Rows come back
 * as a new array; the input is never reordered.
 */
export function useSort<T, K extends string>(rows: readonly T[], columns: SortColumns<T, K>) {
  const [sort, setSort] = useState<SortState<K>>(null);
  const sorted = useMemo(
    () => (sort ? sortRows(rows, columns[sort.key], sort.dir) : [...rows]),
    [rows, columns, sort]
  );
  const th = (key: K): SortProps => ({
    dir: sort?.key === key ? sort.dir : null,
    onSort: () => {
      const sample = rows.map(columns[key]).find((v) => v != null && v !== "");
      setSort((s) => nextSort(s, key, sample));
    },
  });
  return { sorted, th };
}

const ARIA = { asc: "ascending", desc: "descending" } as const;

/** A <th> whose label sorts the table when clicked. */
export function SortTh({
  dir,
  onSort,
  align = "left",
  children,
}: SortProps & { align?: "left" | "right"; children: ReactNode }) {
  const Icon = dir === "asc" ? ArrowUp : dir === "desc" ? ArrowDown : ChevronsUpDown;
  const icon = <Icon size={12} aria-hidden className={`shrink-0 ${dir ? "" : "opacity-40"}`} />;
  return (
    <th className={`px-4 py-3 ${align === "right" ? "text-right" : ""}`} aria-sort={dir ? ARIA[dir] : "none"}>
      <button
        type="button"
        onClick={onSort}
        className={`inline-flex items-center gap-1 whitespace-nowrap uppercase tracking-wider transition-colors hover:text-ink ${dir ? "text-ink" : ""}`}
      >
        {/* Right-aligned: icon first, so the label's end lines up with the numbers below. */}
        {align === "right" && icon}
        {children}
        {align !== "right" && icon}
      </button>
    </th>
  );
}
