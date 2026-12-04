"use client";

import { useState } from "react";
import { Card } from "@/components/ui";
import { CountUp } from "@/components/motion";
import GlassSlider from "@/components/glass/GlassSlider";
import GlassSegmented, { type Segment } from "@/components/glass/GlassSegmented";

/** Slider-maximum earnings (gross, before per-campaign platform fee): 1M views/clip × $300/100K × 100 clips. */
const MAX_EARNINGS = 240_000;

const PLATFORMS: Segment<string>[] = [
  { value: "TikTok", label: "TikTok" },
  { value: "Instagram Reels", label: "Instagram Reels", short: "Reels" },
  { value: "YouTube Shorts", label: "YouTube Shorts", short: "Shorts" },
  { value: "X", label: "X" },
];

/** Result scale is logarithmic ($1 → $240K) so it visibly moves with every
 *  slider; a linear bar sat at ~0% for any realistic estimate. */
const LOG_MAX = Math.log10(MAX_EARNINGS);
const logPct = (n: number) => Math.max(1.5, Math.min(100, (Math.log10(Math.max(1, n)) / LOG_MAX) * 100));
const SCALE_TICKS = [
  { at: 1, label: "$1" },
  { at: 100, label: "$100" },
  { at: 10_000, label: "$10K" },
  { at: MAX_EARNINGS, label: "$240K" },
];

function fmt(n: number) {
  return n >= 1_000_000
    ? `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`
    : n >= 1_000
      ? `${(n / 1_000).toFixed(n % 1_000 === 0 ? 0 : 1)}K`
      : `${n}`;
}

/**
 * Earnings calculator — monochrome reskin. Same math, same sliders.
 * The rate is explicitly an example; the result is explicitly an estimate.
 * Views slider is logarithmic (1K–1M) so the whole track stays useful.
 */
export function EarningsCalculator() {
  const [platform, setPlatform] = useState(PLATFORMS[0].value);
  const [ratePer100k, setRatePer100k] = useState(50);
  // log10 of views: 3 → 1K, 6 → 1M
  const [viewsExp, setViewsExp] = useState(Math.log10(25_000));
  const [clipsPerMonth, setClipsPerMonth] = useState(20);

  const viewsPerClip = Math.round(Math.pow(10, viewsExp) / 1000) * 1000;
  // Gross estimate — Wondeed's platform fee is set per campaign, so the
  // dashboard shows each clipper's net. Keep the calculator honest: no take applied.
  const earnings = (viewsPerClip / 100_000) * ratePer100k * clipsPerMonth;
  const perClip = (viewsPerClip / 100_000) * ratePer100k;

  return (
    <Card className="p-6 md:p-8">
      <div>
        <span className="text-sm font-semibold text-ink" id="calc-platform">
          Platform
        </span>
        <div className="mt-3">
          <GlassSegmented options={PLATFORMS} value={platform} onChange={setPlatform} labelledBy="calc-platform" />
        </div>
      </div>

      <div className="mt-8 space-y-7">
        <GlassSlider
          label="Example rate"
          display={`$${ratePer100k} / 100K views`}
          min={10}
          max={300}
          step={5}
          value={ratePer100k}
          minLabel="$10"
          maxLabel="$300"
          onChange={setRatePer100k}
          ariaLabel="Example rate per 100K views"
        />
        <GlassSlider
          label="Avg. views per clip"
          display={fmt(viewsPerClip)}
          min={3}
          max={6}
          step={0.01}
          value={viewsExp}
          minLabel="1K"
          maxLabel="1M"
          onChange={setViewsExp}
          ariaLabel="Average views per clip"
        />
        <GlassSlider
          label="Clips per month"
          display={`${clipsPerMonth}`}
          min={1}
          max={100}
          step={1}
          value={clipsPerMonth}
          minLabel="1"
          maxLabel="100"
          onChange={setClipsPerMonth}
          ariaLabel="Clips per month"
        />
      </div>

      {/* Result: a deep glass well (always dark) with a soft light pool
          behind the figure, so it reads as the payoff of the sliders. */}
      <div className="on-dark relative mt-8 overflow-hidden rounded-card bg-black/90 p-6 text-center text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.12),0_24px_60px_-30px_rgb(0_0_0/0.9)] ring-1 ring-inset ring-white/10 md:p-8">
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-[-40%] h-[120%] w-[80%] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(255_255_255/0.14),transparent)]" />
        <div className="relative text-xs sm:text-[11px] font-semibold uppercase tracking-[0.2em] text-white/55">
          Estimated monthly earnings
        </div>
        <div className="display relative mt-3 text-5xl text-white md:text-6xl">
          <CountUp
            value={earnings}
            format="usd"
          />
        </div>
        {/* Log scale so the marker moves with every slider ($1 → $240K). */}
        <div
          className="relative mx-auto mt-6 max-w-md"
          role="img"
          aria-label={`Estimated $${Math.round(earnings).toLocaleString("en-US")} a month, on a scale up to $${MAX_EARNINGS.toLocaleString("en-US")}`}
        >
          <div className="h-2 overflow-hidden rounded-full bg-white/10 shadow-[inset_0_1px_2px_rgb(0_0_0/0.5)]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-white/60 to-white shadow-[0_0_12px_rgb(255_255_255/0.5)] transition-[width] duration-300 ease-smooth"
              style={{ width: `${logPct(earnings)}%` }}
              aria-hidden
            />
          </div>
          <div aria-hidden className="relative mt-2 h-4 text-xs sm:text-[11px] text-white/45 tnum">
            {SCALE_TICKS.map((t, i) => (
              <span
                key={t.label}
                className="absolute top-0"
                style={{
                  left: `${logPct(t.at)}%`,
                  transform: i === 0 ? "none" : i === SCALE_TICKS.length - 1 ? "translateX(-100%)" : "translateX(-50%)",
                }}
              >
                {t.label}
              </span>
            ))}
          </div>
        </div>
        <div className="relative mt-3 text-sm text-white/65">
          ≈ ${perClip.toLocaleString("en-US", { maximumFractionDigits: 2 })} per clip ×{" "}
          {clipsPerMonth} clips
        </div>
        <p className="relative mx-auto mt-4 max-w-md text-xs leading-relaxed text-white/45">
          Estimates only, before Wondeed&apos;s platform fee (set per campaign) — actual earnings depend on campaign rates and verified views.
        </p>
      </div>
    </Card>
  );
}
