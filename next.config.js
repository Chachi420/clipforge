/** @type {import('next').NextConfig} */
const nextConfig = {
  // Don't advertise the framework in an x-powered-by header.
  poweredByHeader: false,
  // Nothing uses next/image (plain <img> only), so turn the optimizer off
  // rather than ship an unused public endpoint.
  images: { unoptimized: true },
  experimental: {
    // How long the browser reuses an already-visited page before asking the
    // server again (seconds). Clip views/earnings only change on the daily
    // scan-clips cron, and the user's own edits call revalidatePath (which
    // clears this cache immediately), so a minute of reuse is safe.
    // Pinned explicitly: Next 15 drops the dynamic default from 30 to 0.
    // static also covers pages loaded ahead of a click (components/WarmLink.tsx).
    staleTimes: { dynamic: 60, static: 60 },
  },
  // Old public URLs that other sites still link to.
  async redirects() {
    return [
      { source: "/terms", destination: "/policies/terms-of-service", permanent: true },
      { source: "/privacy", destination: "/policies/privacy-policy", permanent: true },
      { source: "/clippers", destination: "/", permanent: true },
      // /clip is the same page as /; one URL keeps every link signal on the home page.
      { source: "/clip", destination: "/", permanent: true },
      // Feedback became Support (Dec 2026).
      { source: "/:area(dashboard|brand|admin)/feedback", destination: "/:area/support", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Conservative CSP: no script restrictions yet (the theme bootstrap
          // and JSON-LD are inline), but blocks plugins, <base> hijacking,
          // framing by other sites and mixed content.
          {
            key: "Content-Security-Policy",
            value: "base-uri 'self'; object-src 'none'; frame-ancestors 'self'; upgrade-insecure-requests",
          },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        ],
      },
    ];
  },
};
module.exports = nextConfig;
