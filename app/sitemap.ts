import type { MetadataRoute } from "next";
import { BLOG_POSTS } from "@/lib/blog-posts";
import { getAllDocsSlugs } from "@/lib/docs-articles";

const SITE_URL = "https://wondeed.com";

// Public marketing routes only — /dashboard, /admin, /login, /auth are excluded.
// /clip and /docs/welcome are left out: their canonicals are / and /docs.
// No lastModified: we don't track real edit dates, and a build-time stamp is
// worse than none (search engines learn to ignore it).
// Note: /policies has no index page; the four policy documents are listed instead.
const STATIC_ROUTES = [
  "/",
  "/brands",
  "/campaigns",
  "/pricing",
  "/faq",
  "/trust",
  "/onboard",
  "/blog",
  "/docs",
  "/contact",
  "/policies/clipper-terms",
  "/policies/privacy-policy",
  "/policies/terms-of-service",
  "/policies/grievance-officer",
];

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...STATIC_ROUTES.map((path) => ({
      url: `${SITE_URL}${path}`,
      changeFrequency: "weekly" as const,
      priority: path === "/" ? 1 : 0.8,
    })),
    ...BLOG_POSTS.map((post) => ({
      url: `${SITE_URL}/blog/${post.slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    ...getAllDocsSlugs().filter((slug) => slug !== "welcome").map((slug) => ({
      url: `${SITE_URL}/docs/${slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}
