/**
 * Site-wide ambient backdrop (fixed, behind everything): slow-drifting pools
 * of light, a faint dot grid and fine grain. It keeps pages from reading as
 * flat dead black/white and gives every glass surface something to refract
 * and reflect. Monochrome, theme-aware, static under reduced motion. Pure
 * CSS (see .ambient in globals.css); purely decorative.
 */
export default function Ambient() {
  return (
    <div aria-hidden className="ambient">
      <div className="ambient-orb ambient-orb-a" />
      <div className="ambient-orb ambient-orb-b" />
      <div className="ambient-orb ambient-orb-c" />
      <div className="ambient-grid" />
      <div className="ambient-grain" />
    </div>
  );
}
