"use client";

import { useEffect, useRef } from "react";

/**
 * One silent looping clip in the hero wall. Starts as its poster (so the
 * wall paints instantly and works without JS), then plays only while on
 * screen. Stays a still image for reduced-motion users and on data-saver
 * or 2G connections — the wall is decoration, never worth their data.
 */
export default function WallVideo({ src, poster, eager }: { src: string; poster: string; eager?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    const thrifty = !!conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType ?? "");
    if (reduced || thrifty) return;

    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          if (v.preload === "none") v.preload = "auto";
          v.play().catch(() => {
            /* autoplay refused (e.g. low-power mode): poster stays */
          });
        } else {
          v.pause();
        }
      },
      { rootMargin: "100px" }
    );
    io.observe(v);
    return () => io.disconnect();
  }, []);

  return (
    <video
      ref={ref}
      src={src}
      poster={poster}
      muted
      loop
      playsInline
      disablePictureInPicture
      disableRemotePlayback
      preload={eager ? "metadata" : "none"}
      tabIndex={-1}
      aria-hidden
      className="aspect-[9/16] w-full rounded-2xl bg-ink/10 object-cover"
    />
  );
}
