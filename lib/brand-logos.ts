/**
 * Official logos bundled with the site for brands we run campaigns for,
 * so they show correctly even when the brand's database record has no
 * logo_url (the marquee otherwise falls back to initials). Files live in
 * /public/brands and come from each brand's own CDN / brand kit.
 *
 * Matched on the campaign or brand name, so "Kick Clipping Program"
 * resolves to Kick.
 */
export type KnownBrandLogo = {
  /** Brand name for alt text / screen readers. */
  label: string;
  /** Square mark for avatars (campaign cards, sidebar). */
  mark: string;
  /** Full wordmark for the brand strip. */
  wordmark: string;
  /** viewBox aspect (width / height) of the wordmark, to reserve space. */
  wordmarkAspect: number;
  /** Tile colour behind the logo — the brand's own background, so a
   *  colour logo keeps its contrast in both light and dark theme. */
  tile: string;
};

const KNOWN: { match: RegExp; logo: KnownBrandLogo }[] = [
  {
    match: /\bkick\b/i,
    logo: {
      label: "Kick",
      mark: "/brands/kick-mark.svg",
      wordmark: "/brands/kick.svg",
      wordmarkAspect: 72 / 24,
      tile: "#000000",
    },
  },
];

export function knownBrandLogo(name: string | null | undefined): KnownBrandLogo | null {
  if (!name) return null;
  return KNOWN.find((k) => k.match.test(name))?.logo ?? null;
}
