import type { CSSProperties } from "react";
import {
  Clapperboard,
  Gamepad2,
  GraduationCap,
  Mic,
  Music,
  Radio,
  Rocket,
  ShoppingBag,
  Sparkles,
  Swords,
  Trophy,
  Tv,
  type LucideIcon,
} from "lucide-react";
import type { ShowcaseBrand, ShowcaseClip } from "@/lib/showcase";
import { knownBrandLogo } from "@/lib/brand-logos";
import heroClipsJson from "@/lib/hero-clips.json";
import WallVideo from "./WallVideo";

/** Sample loops bundled with the site — add with scripts/make-hero-clip.mjs. */
type HeroClip = { id: string; src: string; poster: string; label?: string };
const heroClips = heroClipsJson as HeroClip[];

/** Repeat a short list so one copy is wider than the screen, then double
 *  it: the CSS loop slides exactly one copy (-50%) and restarts seamlessly. */
function loopItems<T>(items: T[], minPerCopy: number): T[] {
  if (items.length === 0) return [];
  const copy: T[] = [];
  while (copy.length < minPerCopy) copy.push(...items);
  return [...copy, ...copy];
}

function Monogram({ name }: { name: string }) {
  const letters = name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      aria-hidden
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-bold text-paper"
    >
      {letters}
    </span>
  );
}

/** Kinds of brands that grow with clipping — no brand names or logos, so
 *  the strip never implies a company is a Wondeed customer. */
const CLIPPING_CATEGORIES: { label: string; icon: LucideIcon }[] = [
  { label: "Streamers", icon: Radio },
  { label: "Podcasts", icon: Mic },
  { label: "Gaming", icon: Gamepad2 },
  { label: "Music labels", icon: Music },
  { label: "Apps & startups", icon: Rocket },
  { label: "Creators", icon: Sparkles },
  { label: "Sports", icon: Trophy },
  { label: "TV & shows", icon: Tv },
  { label: "Esports", icon: Swords },
  { label: "Consumer brands", icon: ShoppingBag },
  { label: "Films & trailers", icon: Clapperboard },
  { label: "Educators", icon: GraduationCap },
];

/**
 * Auto-scrolling strip of the kinds of brands that grow with clipping.
 * Pauses on hover/focus; static and wrapped under reduced motion.
 */
export function CategoryMarquee({ label = "Built for brands that grow with clipping" }: { label?: string }) {
  const items = loopItems(CLIPPING_CATEGORIES, 12);
  const half = items.length / 2;
  return (
    // No band of its own: sits on the page background (black in dark mode).
    <section aria-label={label} className="py-6 sm:py-8">
      <p className="micro-label mx-auto max-w-site px-6 text-center lg:px-10">{label}</p>
      <div className="marquee mt-4 overflow-hidden sm:mt-6">
        <ul
          className="marquee-track gap-2.5 sm:gap-4"
          style={{ "--marquee-duration": `${Math.max(30, half * 4)}s` } as CSSProperties}
        >
          {items.map(({ label: name, icon: Icon }, i) => (
            <li
              key={`${name}-${i}`}
              aria-hidden={i >= half}
              // Compact on phones so 3+ categories show at once.
              className="glass flex shrink-0 items-center gap-2 rounded-full py-1.5 pl-1.5 pr-4 sm:gap-3 sm:py-2 sm:pl-2 sm:pr-5"
            >
              <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-paper sm:h-9 sm:w-9">
                <Icon size={15} strokeWidth={2} className="sm:h-[17px] sm:w-[17px]" />
              </span>
              <span className="whitespace-nowrap text-sm font-semibold text-ink sm:text-base">{name}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** At or below this many brands the strip is a still row, not a loop. */
const STILL_MAX = 3;

/**
 * Infinite, auto-scrolling strip of the brands running live campaigns.
 * Pauses on hover/focus; static and wrapped under reduced motion.
 */
export function BrandMarquee({
  brands,
  label = "Brands running campaigns on Wondeed",
}: {
  brands: ShowcaseBrand[];
  label?: string;
}) {
  if (brands.length === 0) return null;
  // A handful of brands looped forever just repeats the same pill; show
  // them once, centred and still, until there are enough to scroll.
  const still = brands.length <= STILL_MAX;
  const items = still ? brands : loopItems(brands, 10);
  const half = items.length / 2;
  return (
    <section aria-label={label} className="border-y border-line/10 bg-surface/60 py-8">
      <p className="micro-label mx-auto max-w-site px-6 text-center lg:px-10">{label}</p>
      <div className={still ? "mt-6" : "marquee mt-6 overflow-hidden"}>
        <ul
          className={still ? "mx-auto flex max-w-site flex-wrap justify-center gap-4 px-6" : "marquee-track gap-4"}
          style={still ? undefined : ({ "--marquee-duration": `${Math.max(25, half * 4)}s` } as CSSProperties)}
        >
          {items.map((b, i) => {
            const known = knownBrandLogo(b.name);
            return (
            <li
              key={`${b.name}-${i}`}
              aria-hidden={!still && i >= half}
              className="glass flex shrink-0 items-center gap-3 rounded-full py-2 pl-2 pr-5"
            >
              {known ? (
                // Official wordmark, as clipping.net shows it — on the brand's
                // own tile so the colour logo keeps contrast in light theme too.
                <span
                  className="flex h-9 shrink-0 items-center rounded-full px-4 ring-1 ring-inset ring-white/10"
                  style={{ background: known.tile }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={known.wordmark}
                    alt=""
                    width={Math.round(16 * known.wordmarkAspect)}
                    height={16}
                    className="h-4 w-auto"
                  />
                </span>
              ) : b.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={b.logoUrl}
                  alt=""
                  loading="lazy"
                  className="h-9 w-9 shrink-0 rounded-full bg-paper object-cover"
                />
              ) : (
                <Monogram name={b.name} />
              )}
              {/* The wordmark already names a known brand; keep the full
                  campaign name for screen readers only. */}
              <span className={known ? "sr-only" : "whitespace-nowrap font-semibold text-ink"}>{b.name}</span>
              {b.live ? (
                <span className="flex items-center gap-1.5 text-xs font-semibold text-status-success">
                  <span aria-hidden className="h-2 w-2 rounded-full bg-status-success" />
                  Live
                </span>
              ) : null}
              {b.ratePer100k ? (
                <span className="tnum whitespace-nowrap text-sm text-ink-faint">
                  ${b.ratePer100k.toLocaleString("en-US")}/100K
                </span>
              ) : null}
            </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/** Tile tints for the placeholder clips — built from --ink so they read on
 *  both the white (light) and black (dark) page; fixed greys vanished on black. */
const PLACEHOLDER_TONES = [
  "from-ink/[0.16] to-ink/[0.05]",
  "from-ink/[0.12] to-ink/[0.03]",
  "from-ink/[0.20] to-ink/[0.06]",
  "from-ink/[0.10] to-ink/[0.04]",
  "from-ink/[0.14] to-ink/[0.02]",
];

/** Abstract 9:16 "clip" used when there are no real clips yet (demo,
 *  launch): a phone-video silhouette — side actions, avatar, caption lines,
 *  progress bar — so the wall reads as short-form video, not empty boxes. */
function PlaceholderClip({ tone }: { tone: string }) {
  return (
    <div className={`relative aspect-[9/16] w-full overflow-hidden rounded-2xl bg-gradient-to-b ring-1 ring-inset ring-ink/10 ${tone}`}>
      <div className="absolute right-[8%] top-[46%] flex flex-col gap-[0.6rem]">
        {[0, 1, 2].map((k) => (
          <span key={k} className="block h-[0.9rem] w-[0.9rem] rounded-full bg-ink/20" />
        ))}
      </div>
      <div className="absolute inset-x-[8%] bottom-[9%]">
        <div className="flex items-center gap-2">
          <span className="block h-5 w-5 rounded-full bg-ink/25" />
          <span className="block h-1.5 w-1/3 rounded-full bg-ink/25" />
        </div>
        <span className="mt-2 block h-1.5 w-4/5 rounded-full bg-ink/15" />
        <span className="mt-1.5 block h-1.5 w-1/2 rounded-full bg-ink/15" />
      </div>
      <div className="absolute inset-x-0 bottom-0 h-[3px] bg-ink/10">
        <span className="block h-full w-2/5 bg-ink/30" />
      </div>
    </div>
  );
}

/**
 * Decorative backdrop for the hero: columns of real clip thumbnails drifting
 * upward, dimmed under a gradient so text and glass buttons stay readable.
 * Purely visual (aria-hidden); falls back to abstract 9:16 tiles.
 */
type WallTile =
  | { kind: "thumb"; clip: ShowcaseClip }
  | { kind: "video"; clip: HeroClip }
  | null;

export function ClipWall({ clips }: { clips: ShowcaseClip[] }) {
  const COLS = 6;
  // Real campaign clips first (thumbnails), then the bundled sample loops
  // (lib/hero-clips.json), then abstract placeholders to fill the grid.
  const pool: WallTile[] = [
    ...clips.map((clip) => ({ kind: "thumb" as const, clip })),
    ...heroClips.map((clip) => ({ kind: "video" as const, clip })),
  ];
  const tiles: WallTile[] =
    pool.length >= 6 ? pool : Array.from({ length: 12 }, (_, i) => pool[i] ?? null);
  const columns = Array.from({ length: COLS }, (_, c) =>
    tiles.filter((_, i) => i % COLS === c).concat(tiles.filter((_, i) => (i + 2) % COLS === c))
  );
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute inset-x-[-4%] top-[-10%] flex h-[130%] justify-center gap-3 opacity-60 [transform:rotate(-6deg)] dark:opacity-45 sm:gap-4">
        {columns.map((col, c) => (
          <div
            key={c}
            className={`w-[30vw] max-w-[200px] shrink-0 sm:w-[16vw] ${c >= 4 ? "hidden md:block" : ""} ${c === 0 || c === 5 ? "hidden sm:block" : ""}`}
          >
            <div
              className="wall-col flex flex-col gap-3 sm:gap-4"
              style={
                {
                  "--wall-duration": `${70 + c * 9}s`,
                  animationDirection: c % 2 ? "reverse" : "normal",
                } as CSSProperties
              }
            >
              {[...col, ...col].map((tile, i) =>
                tile?.kind === "video" ? (
                  // Only the first copy of a column plays; its loop-seam
                  // duplicate is the poster, so decoders stay ≤ visible clips.
                  i < col.length ? (
                    <WallVideo key={`${tile.clip.id}-${i}`} src={tile.clip.src} poster={tile.clip.poster} eager={i === 0} />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={`${tile.clip.id}-${i}`}
                      src={tile.clip.poster}
                      alt=""
                      loading="lazy"
                      className="aspect-[9/16] w-full rounded-2xl object-cover"
                    />
                  )
                ) : tile?.kind === "thumb" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={`${tile.clip.id}-${i}`}
                    src={tile.clip.thumbUrl}
                    alt=""
                    loading={i < 3 ? "eager" : "lazy"}
                    className="aspect-[9/16] w-full rounded-2xl object-cover"
                  />
                ) : (
                  <PlaceholderClip
                    key={`ph-${c}-${i}`}
                    tone={PLACEHOLDER_TONES[(c + i) % PLACEHOLDER_TONES.length]}
                  />
                )
              )}
            </div>
          </div>
        ))}
      </div>
      {/* Readability veil: strongest in the middle where the headline sits. */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgb(var(--paper)/0.92)_0%,rgb(var(--paper)/0.75)_45%,rgb(var(--paper)/0.35)_100%)]" />
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-paper to-transparent" />
    </div>
  );
}
