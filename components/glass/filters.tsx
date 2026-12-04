/* Server-safe: static SVG filter + inline init script for Liquid Glass. */

/**
 * SVG displacement map for the lens rim. Red = horizontal shift, green =
 * vertical; the neutral (128,128) centre leaves the middle undistorted so
 * labels stay legible while the edges bend and magnify.
 */
const MAP = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none">` +
    `<defs>` +
    `<linearGradient id="r" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#f00"/></linearGradient>` +
    `<linearGradient id="g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#0f0"/></linearGradient>` +
    `<filter id="b"><feGaussianBlur stdDeviation="5"/></filter>` +
    `</defs>` +
    `<rect width="100" height="100" fill="#000"/>` +
    `<rect width="100" height="100" fill="url(#r)"/>` +
    `<rect width="100" height="100" fill="url(#g)" style="mix-blend-mode:screen"/>` +
    `<rect x="10" y="6" width="80" height="88" rx="40" fill="#808080" filter="url(#b)"/>` +
    `</svg>`
)}`;

/** Mount once (root layout). Defines the #lg-refract filter the lens uses. */
export function LiquidGlassFilters() {
  return (
    <svg aria-hidden width="0" height="0" style={{ position: "absolute", width: 0, height: 0 }}>
      <filter
        id="lg-refract"
        // Sized to the lens itself (objectBoundingBox), not to this 0×0 svg —
        // otherwise the map is empty and the backdrop just shifts (ghosting).
        filterUnits="objectBoundingBox"
        primitiveUnits="objectBoundingBox"
        x="0"
        y="0"
        width="1"
        height="1"
        colorInterpolationFilters="sRGB"
      >
        <feImage href={MAP} x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="map" />
        {/* Scale is a fraction of the lens box (per axis). */}
        <feDisplacementMap in="SourceGraphic" in2="map" scale="0.08" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
}

/**
 * Runs before paint (inline in <head>): marks Chromium browsers, the only
 * engines that apply an SVG filter inside backdrop-filter.
 */
export const refractInit = `(function(){try{var b=navigator.userAgentData&&navigator.userAgentData.brands;if(b&&b.some(function(x){return /Chromium/.test(x.brand)})&&!matchMedia('(prefers-reduced-transparency: reduce)').matches){document.documentElement.classList.add('lg-refract')}}catch(e){}})();`;
