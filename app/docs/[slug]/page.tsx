import type { Metadata } from "next";
import DocsShell from "@/components/DocsShell";
import { getAllDocsSlugs, getDocsArticle } from "@/lib/docs-articles";

export function generateStaticParams() {
  return getAllDocsSlugs().map((slug) => ({ slug }));
}

// Unknown slugs get a real 404 status (notFound() alone would stream a 200).
export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const article = getDocsArticle(params.slug);
  if (!article) return { title: "Doc not found — Wondeed" };
  return {
    title: `${article.title} — Wondeed Docs`,
    description: `Wondeed documentation: ${article.title}.`,
    // "welcome" is the /docs index.
    alternates: { canonical: article.slug === "welcome" ? "/docs" : `/docs/${article.slug}` },
  };
}

export default function DocsArticlePage({ params }: { params: { slug: string } }) {
  return <DocsShell slug={params.slug} />;
}
