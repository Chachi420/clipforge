import { knownBrandLogo } from "@/lib/brand-logos";
import { safeHref } from "@/lib/safe-url";

/**
 * Square brand avatar: the official bundled logo when we have one, else the
 * uploaded icon/logo URL, else the brand's initial. Decorative (aria-hidden)
 * because the brand name is always printed next to it.
 */
export default function BrandMark({
  name,
  src,
  className = "h-11 w-11 rounded-card text-lg",
}: {
  name: string;
  src?: string | null;
  className?: string;
}) {
  const known = knownBrandLogo(name);
  if (known) {
    return (
      <span
        aria-hidden
        className={`flex shrink-0 items-center justify-center overflow-hidden ring-1 ring-inset ring-white/10 ${className}`}
        style={{ background: known.tile }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={known.mark} alt="" className="h-[52%] w-[52%] object-contain" />
      </span>
    );
  }
  const url = src ? safeHref(src) : "";
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt="" aria-hidden loading="lazy" className={`shrink-0 bg-paper object-cover ${className}`} />
    );
  }
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center bg-ink font-extrabold text-paper ${className}`}
    >
      {name.trim().slice(0, 1).toUpperCase()}
    </span>
  );
}
