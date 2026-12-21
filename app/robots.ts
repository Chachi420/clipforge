import type { MetadataRoute } from "next";

const SITE_URL = "https://wondeed.com";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: "/go/" }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
