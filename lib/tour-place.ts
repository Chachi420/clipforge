type Size = { width: number; height: number };
type Box = Size & { left: number; top: number };

const GAP = 20;
const EDGE = 16;
/** Anything narrower is a nav item or a button, which reads better from the side. */
const NARROW = 260;

/** Where the tour card goes next to its target: beside, under, above, else the bottom of the screen. */
export function placeTip(target: Box, tip: Size, view: Size): { left: number; top: number } {
  const clampX = (x: number) => Math.max(EDGE, Math.min(x, view.width - tip.width - EDGE));
  const lowest = view.height - tip.height - EDGE;
  const beside = target.left + target.width + GAP;
  if (target.width < NARROW && beside + tip.width <= view.width - EDGE) {
    return { left: beside, top: Math.max(EDGE, Math.min(target.top, lowest)) };
  }
  const under = target.top + target.height + GAP;
  if (under <= lowest) return { left: clampX(target.left), top: under };
  const above = target.top - GAP - tip.height;
  if (above >= EDGE) return { left: clampX(target.left), top: above };
  return { left: clampX(target.left), top: lowest };
}
