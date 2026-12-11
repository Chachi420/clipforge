import Link from "next/link";
import { ArrowRight } from "lucide-react";

/**
 * Hero CTA: "● 3 campaigns live now →", linking to /campaigns. Short and
 * loud on purpose: the pulsing dot says the site is alive. Renders nothing
 * when no campaign is open, so it never promises an empty page.
 */
export function LiveCampaignsPill({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <Link
      href="/campaigns"
      className="group inline-flex min-h-[48px] items-center gap-2.5 rounded-full border border-emerald-400/40 bg-emerald-400/10 px-5 py-2.5 text-base font-bold text-ink shadow-sm backdrop-blur-sm transition-[border-color,transform,background-color] duration-200 hover:border-emerald-400/70 hover:bg-emerald-400/15 [@media(hover:hover)_and_(prefers-reduced-motion:no-preference)]:hover:-translate-y-0.5 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <span className="relative flex h-2.5 w-2.5" aria-hidden>
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:hidden" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
      </span>
      {count} campaign{count === 1 ? "" : "s"} live now
      <ArrowRight size={16} aria-hidden className="transition-transform duration-200 group-hover:translate-x-0.5" />
    </Link>
  );
}
