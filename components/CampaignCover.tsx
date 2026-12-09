import { knownBrandLogo } from "@/lib/brand-logos";
import { safeHref } from "@/lib/safe-url";
import type { Campaign } from "@/lib/types";

/** Brand links must be http(s); bundled demo assets are root-relative paths. */
function coverSrc(url: string | null | undefined): string | undefined {
  if (url && url.startsWith("/") && !url.startsWith("//")) return url;
  return safeHref(url);
}

/**
 * Poster area for a campaign: the brand's cover image, else the bundled
 * brand mark on its tile colour, else the icon on a dark gradient, else the
 * initial. Decorative: the campaign name is always printed next to it.
 */
export default function CampaignCover({
  campaign,
  className = "",
  eager = false,
}: {
  campaign: Campaign;
  className?: string;
  eager?: boolean;
}) {
  const cover = coverSrc(campaign.coverUrl);
  if (cover) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={cover}
        alt=""
        aria-hidden
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        referrerPolicy="no-referrer"
        className={`h-full w-full object-cover ${className}`}
      />
    );
  }
  const known = knownBrandLogo(campaign.name);
  const icon = safeHref(campaign.iconUrl);
  return (
    <div
      aria-hidden
      className={`flex h-full w-full items-center justify-center ${className}`}
      style={{ background: known?.tile ?? "linear-gradient(135deg, #1c1c1f 0%, #0b0b0c 100%)" }}
    >
      {known ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={known.mark} alt="" className="h-1/3 w-1/3 object-contain" />
      ) : icon ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={icon} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-1/3 max-h-24 w-auto rounded-card object-contain" />
      ) : (
        <span className="text-5xl font-extrabold text-white/80">
          {campaign.name.trim().slice(0, 1).toUpperCase()}
        </span>
      )}
    </div>
  );
}
