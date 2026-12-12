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
    staleTimes: { dynamic: 60, static: 300 },
  },
  // Old public URLs that other sites still link to.
  async redirects() {
    return [
      { source: "/terms", destination: "/policies/terms-of-service", permanent: true },
      { source: "/privacy", destination: "/policies/privacy-policy", permanent: true },
      { source: "/clippers", destination: "/", permanent: true },
      // PayPal is no longer a payout method; the guide moved with it.
      { source: "/blog/get-paid-for-clipping-upi-paypal-crypto", destination: "/blog/get-paid-for-clipping-upi-crypto", permanent: true },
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
