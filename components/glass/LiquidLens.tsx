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

  /* Pointer handlers for the container, matching Apple's controls:
     · the selection never follows a hovering mouse;
     · pressing lifts the selection into the glass lens (until release);
     · touch/pen: press and slide along the bar, the lens follows the
       finger, release selects (like scrubbing the iOS tab bar). */
  const [pressed, setPressed] = useState(false);
  const handlers = {
    onPointerMove(e: React.PointerEvent) {
      if (e.pointerType === "mouse") return;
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
    onPointerLeave() {
      setPressed(false);
    },
    onPointerDown(e: React.PointerEvent) {
      setPressed(true);
      if (e.pointerType === "mouse") return;
      drag.current = { id: e.pointerId, startX: e.clientX, active: false };
    },
    onPointerUp(e: React.PointerEvent) {
      // Let the press read as a lift before settling back.
      window.setTimeout(() => setPressed(false), 140);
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
      setPressed(false);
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

  // Apple's behaviour: at rest the selection is a solid pill inside the
  // track; only while it is pressed, dragged or travelling does it lift
  // into the glass lens (larger than the track, label magnified).
  const lifted = moving || pressed || dragX !== null;

  // The label layer above the lens shows the items in their selected
  // style, clipped to the selection — exactly the pill at rest, and grown
  // to cover the lifted lens (CSS scales it ~1.14 × 1.4) while lifted.
  const gx = lensBox ? (lifted ? Math.round(lensBox.w * 0.08) + 2 : 0) : 0;
  const gy = lifted ? 10 : -3;
  const activeLayerStyle: CSSProperties = lensBox
    ? {
        clipPath: `inset(${-gy}px ${Math.max(0, cw - lensBox.x - lensBox.w - gx)}px ${-gy}px ${Math.max(0, lensBox.x - gx)}px round 9999px)`,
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
      "data-moving": lifted ? "" : undefined,
      "data-dragging": dragX !== null ? "" : undefined,
      style: activeLayerStyle,
    },
    lensProps: {
      "aria-hidden": true as const,
      className: "lg-lens",
      "data-moving": lifted ? "" : undefined,
      "data-ready": ready ? "" : undefined,
      "data-dragging": dragX !== null ? "" : undefined,
      style: lensBox
        ? { transform: `translateX(${lensBox.x}px)`, width: `${lensBox.w}px`, opacity: 1 }
        : { opacity: 0 },
    },
  };
}

