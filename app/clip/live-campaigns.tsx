import Link from "next/link";
import { ArrowRight } from "lucide-react";

/**
 * Hero CTA: "● 3 campaigns live now →", linking to /campaigns. Short and
 * loud on purpose: the pulsing dot says the site is alive. Renders nothing
 * when no campaign is open, so it never promises an empty page.
 * Light theme sits on a busy clip wall, so it gets a solid surface and a
 * green shadow; dark keeps the translucent tint, which already reads.
 */
export function LiveCampaignsPill({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <Link
      href="/campaigns"
      className="group inline-flex min-h-[48px] items-center gap-2.5 rounded-full border border-emerald-500/60 bg-surface px-5 py-2.5 text-base font-bold text-ink shadow-lg shadow-emerald-600/15 ring-4 ring-emerald-500/10 backdrop-blur-sm transition-[border-color,transform,background-color,box-shadow] duration-200 hover:border-emerald-600 hover:shadow-xl hover:shadow-emerald-600/20 dark:border-emerald-400/40 dark:bg-emerald-400/10 dark:shadow-none dark:ring-0 dark:hover:border-emerald-400/70 dark:hover:bg-emerald-400/15 [@media(hover:hover)_and_(prefers-reduced-motion:no-preference)]:hover:-translate-y-0.5 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <span className="relative flex h-2.5 w-2.5" aria-hidden>
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75 dark:bg-emerald-400 motion-reduce:hidden" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
      </span>
      {count} campaign{count === 1 ? "" : "s"} live now
      <ArrowRight size={16} aria-hidden className="transition-transform duration-200 group-hover:translate-x-0.5" />
    </Link>
  );
}
