"use client";

import { useState } from "react";
import { Play } from "lucide-react";

interface ExplainerVideoProps {
  videoId: string;
  title: string;
}

/**
 * Click-to-load YouTube embed: shows the thumbnail until the visitor presses
 * play, so the page doesn't pay for YouTube's player scripts on every load.
 */
export function ExplainerVideo({ videoId, title }: ExplainerVideoProps) {
  const [playing, setPlaying] = useState(false);
  const id = encodeURIComponent(videoId);

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-card border border-line/10 bg-black shadow-[0_30px_60px_-20px_rgba(11,14,19,0.35)]">
      {!videoId ? (
        // Dev-only placeholder: the page hides this section in production until an ID is set.
        <p className="absolute inset-0 flex items-center justify-center px-6 text-sm text-white/60">
          Video placeholder: set EXPLAINER_VIDEO_ID in app/clip/page.tsx
        </p>
      ) : playing ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`}
          title={title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          className="absolute inset-0 h-full w-full"
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          aria-label={`Play video: ${title}`}
          className="group absolute inset-0 flex items-center justify-center"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- remote YouTube thumbnail, not worth an images.remotePatterns entry */}
          <img
            src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`}
            alt=""
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover opacity-80 transition-opacity duration-micro group-hover:opacity-90"
          />
          <span className="glass on-dark relative flex h-20 w-20 items-center justify-center rounded-full text-white transition-transform duration-micro group-hover:scale-105">
            <Play size={28} aria-hidden className="translate-x-0.5" fill="currentColor" />
          </span>
        </button>
      )}
    </div>
  );
}
