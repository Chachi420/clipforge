"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";

/* ------------------------------------------------------------------ */
/* Liquid Glass lens — the bubble that springs between nav items.      */
/*                                                                     */
/* It sits ABOVE the items (pointer-events: none) so its backdrop      */
/* filter bends the label underneath, like the iOS 26 tab bar. While   */
/* it travels it swells past the bar's edges, then settles.            */
/* Refraction itself is CSS (globals.css .lg-lens): Chromium gets an   */
/* SVG displacement filter, Safari/Firefox a plain blur + rim.         */
/* ------------------------------------------------------------------ */

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

type Box = { x: number; w: number };

/**
 * Tracks the item the lens should sit on. `activeIndex` is the current
 * route; hovering (mouse) or dragging (touch) previews another item.
 * Items are found by `[data-lens-item]` inside the container, in order.
 */
export function useLiquidLens(
  containerRef: RefObject<HTMLElement>,
  activeIndex: number,
  { onDragSelect }: { onDragSelect?: (index: number) => void } = {}
) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [dragX, setDragX] = useState<number | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [moving, setMoving] = useState(false);
  const [ready, setReady] = useState(false);
  const settleTimer = useRef<number>();
  const drag = useRef<{ id: number; startX: number; active: boolean } | null>(null);

  const items = useCallback(
    () => Array.from(containerRef.current?.querySelectorAll<HTMLElement>("[data-lens-item]") ?? []),
    [containerRef]
  );

  const target = hoverIndex ?? activeIndex;

  const [cw, setCw] = useState(0);
  const measure = useCallback(() => {
    const el = items()[target];
    const root = containerRef.current;
    if (root) setCw(root.offsetWidth);
    if (!el || !root) {
      setBox(null);
      return;
    }
    setBox({ x: el.offsetLeft, w: el.offsetWidth });
  }, [items, target, containerRef]);

  // Re-measure when the target changes or the bar resizes (fonts, viewport).
  useIsoLayoutEffect(() => {
    measure();
  }, [measure]);
  useEffect(() => {
    const root = containerRef.current;
    if (!root || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(root);
    return () => ro.disconnect();
  }, [measure, containerRef]);

  // First placement is instant; only later moves animate.
  useEffect(() => {
    if (box && !ready) {
      const raf = requestAnimationFrame(() => setReady(true));
      return () => cancelAnimationFrame(raf);
    }
  }, [box, ready]);

  // Swell while travelling, settle shortly after arriving.
  const prevTarget = useRef(target);
  useEffect(() => {
    if (!ready || prevTarget.current === target) return;
    prevTarget.current = target;
    setMoving(true);
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => setMoving(false), 420);
  }, [target, ready]);
  useEffect(() => () => window.clearTimeout(settleTimer.current), []);

  const indexAtX = useCallback(
    (clientX: number) => {
      const list = items();
      let best = -1;
      let bestDist = Infinity;
      list.forEach((el, i) => {
        const r = el.getBoundingClientRect();
        const d = Math.abs(clientX - (r.left + r.width / 2));
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      });
      return best;
    },
    [items]
  );

  /* Pointer handlers for the container. Mouse: hover previews.
     Touch/pen: press and slide along the bar, the lens follows the
     finger, release selects (like scrubbing the iOS tab bar). */
  const handlers = {
    onPointerMove(e: React.PointerEvent) {
      if (e.pointerType === "mouse") {
        const i = indexAtX(e.clientX);
        setHoverIndex(i >= 0 ? i : null);
        return;
      }
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      if (!d.active && Math.abs(e.clientX - d.startX) > 8) {
        d.active = true;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }
      if (d.active) {
        const root = containerRef.current;
        if (!root) return;
        const r = root.getBoundingClientRect();
        setDragX(e.clientX - r.left);
        const i = indexAtX(e.clientX);
        setHoverIndex(i >= 0 ? i : null);
      }
    },
    onPointerLeave(e: React.PointerEvent) {
      if (e.pointerType === "mouse") setHoverIndex(null);
    },
    onPointerDown(e: React.PointerEvent) {
      if (e.pointerType === "mouse") return;
      drag.current = { id: e.pointerId, startX: e.clientX, active: false };
    },
    onPointerUp(e: React.PointerEvent) {
      const d = drag.current;
      drag.current = null;
      if (!d || d.id !== e.pointerId) return;
      if (d.active) {
        const i = indexAtX(e.clientX);
        setDragX(null);
        setHoverIndex(null);
        if (i >= 0 && i !== activeIndex) onDragSelect?.(i);
      }
    },
    onPointerCancel() {
      drag.current = null;
      setDragX(null);
      setHoverIndex(null);
    },
    // A finished drag must not also fire the link under the finger.
    onClickCapture(e: React.MouseEvent) {
      if (dragX !== null) e.preventDefault();
    },
  };

  // While dragging, centre the lens on the finger instead of an item.
  const lensBox: Box | null =
    dragX !== null && box ? { x: dragX - box.w / 2, w: box.w } : box;

  // The "seen through the lens" layer (reference video): a copy of the
  // items in their active style, clipped to the lens and magnified around
  // its centre, so whatever the lens passes over lights up and swells —
  // half-lit mid-crossing — in every browser, no SVG filter needed.
  const activeLayerStyle: CSSProperties = lensBox
    ? {
        clipPath: `inset(-8px ${Math.max(0, cw - lensBox.x - lensBox.w)}px -8px ${Math.max(0, lensBox.x)}px round 9999px)`,
        transformOrigin: `${lensBox.x + lensBox.w / 2}px 50%`,
        opacity: 1,
      }
    : { opacity: 0 };

  return {
    handlers,
    hoverIndex,
    activeLayerProps: {
      "aria-hidden": true as const,
      className: "lg-active-layer",
      "data-ready": ready ? "" : undefined,
      "data-moving": moving || dragX !== null ? "" : undefined,
      "data-dragging": dragX !== null ? "" : undefined,
      style: activeLayerStyle,
    },
    lensProps: {
      "aria-hidden": true as const,
      className: "lg-lens",
      "data-moving": moving || dragX !== null ? "" : undefined,
      "data-ready": ready ? "" : undefined,
      "data-dragging": dragX !== null ? "" : undefined,
      style: lensBox
        ? { transform: `translateX(${lensBox.x}px)`, width: `${lensBox.w}px`, opacity: 1 }
        : { opacity: 0 },
    },
  };
}

