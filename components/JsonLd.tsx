import { serializeJsonLd } from "@/lib/json-ld";

/**
 * Renders a JSON-LD structured-data block. Facts only — never invent
 * addresses, founding dates, ratings, or other claims for schema.
 * Serialised by serializeJsonLd, which makes user-written text safe here.
 */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}

export const SITE_URL = "https://wondeed.com";

export function organizationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Wondeed",
    url: SITE_URL,
    logo: `${SITE_URL}/apple-icon`,
    description:
      "Wondeed is a pay-per-view clipping marketplace. Brands run clipping campaigns; clippers post clips and earn per verified view.",
  };
}

export function websiteSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Wondeed",
    url: SITE_URL,
  };
}

export function faqPageSchema(items: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((it) => ({
      "@type": "Question",
      name: it.q,
      acceptedAnswer: { "@type": "Answer", text: it.a },
    })),
  };
}

/** `path` of each crumb is site-relative, home first. */
export function breadcrumbSchema(crumbs: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.name,
      item: `${SITE_URL}${c.path}`,
    })),
  };
}

export function blogPostingSchema(post: {
  slug: string;
  title: string;
  excerpt: string;
  published: string;
  updated?: string;
}) {
  const organization = { "@type": "Organization", name: "Wondeed", url: SITE_URL };
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.excerpt,
    url: `${SITE_URL}/blog/${post.slug}`,
    mainEntityOfPage: `${SITE_URL}/blog/${post.slug}`,
    datePublished: post.published,
    dateModified: post.updated ?? post.published,
    image: `${SITE_URL}/opengraph-image`,
    author: organization,
    publisher: organization,
  };
}
