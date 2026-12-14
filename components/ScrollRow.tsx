"use client";

import { Children, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

const arrowCls =
  "absolute top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-line/15 bg-paper text-ink shadow-lg transition-colors hover:bg-surface sm:flex";

/**
 * A row that scrolls sideways: swipe or trackpad, plus arrows for a mouse,
 * shown only while there is more on that side. The arrows are hidden from
 * screen readers and the Tab order, because tabbing through the cards scrolls
 * them into view. The padding and matching negative margins leave
 * room for the cards' hover lift and focus ring, which scrolling would clip.
 */
export default function ScrollRow({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const count = Children.count(children);
  const [more, setMore] = useState({ left: false, right: false });

  useEffect(() => {
    const row = ref.current;
    if (!row) return;
    const measure = () => {
      const left = row.scrollLeft > 4;
      const right = row.scrollLeft + row.clientWidth < row.scrollWidth - 4;
      // Same object back when nothing changed, so scrolling doesn't re-render.
      setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
    };
    measure();
    const resized = new ResizeObserver(measure);
    resized.observe(row);
    row.addEventListener("scroll", measure, { passive: true });
    return () => {
      resized.disconnect();
      row.removeEventListener("scroll", measure);
    };
  }, [count]);

  const go = (direction: 1 | -1) => {
    const row = ref.current;
    if (!row) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.scrollBy({ left: direction * row.clientWidth * 0.8, behavior: still ? "auto" : "smooth" });
  };

  return (
    <div className="relative">
      <div
        ref={ref}
        // Browsers leave a half-visible card where it is. Keyboard focus only:
        // scrolling on a mouse press would move the card before the click lands.
        onFocus={(e) => {
          if (e.target.matches(":focus-visible")) e.target.scrollIntoView({ inline: "nearest", block: "nearest" });
        }}
        className="-mx-4 -mb-10 -mt-3 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pb-10 pt-3 [scrollbar-width:none] sm:-mx-8 sm:scroll-px-8 sm:px-8 [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      {more.left && (
        <button type="button" tabIndex={-1} aria-hidden onClick={() => go(-1)} className={`${arrowCls} -left-4`}>
          <ChevronLeft size={20} />
        </button>
      )}
      {more.right && (
        <button type="button" tabIndex={-1} aria-hidden onClick={() => go(1)} className={`${arrowCls} -right-4`}>
          <ChevronRight size={20} />
        </button>
      )}
    </div>
  );
}
