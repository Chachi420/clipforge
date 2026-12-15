"use client";

import { useSyncExternalStore } from "react";

const FORMAT: Record<"day" | "minute", Intl.DateTimeFormatOptions> = {
  day: { month: "short", day: "numeric", year: "numeric" },
  minute: { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" },
};
const never = () => () => {};

/** A date in the viewer's own timezone. The server doesn't know it, so the
 *  first paint is UTC and React swaps it without a hydration warning. */
export default function LocalTime({ iso, to }: { iso: string; to: keyof typeof FORMAT }) {
  const show = (timeZone?: string) => new Date(iso).toLocaleString("en-US", { ...FORMAT[to], timeZone });
  const text = useSyncExternalStore(never, () => show(), () => show("UTC"));
  return <time dateTime={iso}>{text}</time>;
}
