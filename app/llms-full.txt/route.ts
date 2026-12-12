import { DOCS_ARTICLES } from "@/lib/docs-articles";
import { BLOG_POSTS } from "@/lib/blog-posts";
import { SITE_URL } from "@/components/JsonLd";
import { nodeToMarkdown } from "@/lib/node-to-markdown";

// Built once per deploy from the same source as /docs and /blog.
export const dynamic = "force-static";

/** Article markdown one heading level down, under its "## title". */
const nested = (node: unknown) => nodeToMarkdown(node, SITE_URL).replace(/^(#{2,}) /gm, "#$1 ");

export function GET(): Response {
  const docs = DOCS_ARTICLES.map(
    (a) => `## ${a.title}\n\nSource: ${SITE_URL}/docs/${a.slug}\n\n${nested(a.body)}`
  );
  const posts = BLOG_POSTS.map(
    (p) =>
      `## ${p.title}\n\nSource: ${SITE_URL}/blog/${p.slug} · Published ${p.published}` +
      (p.updated ? ` · Updated ${p.updated}` : "") +
      `\n\n${nested(p.content)}`
  );
  const body = [
    "# Wondeed: full docs and guides",
    `All Wondeed help docs and blog guides as plain text. Summary: ${SITE_URL}/llms.txt · Pricing: ${SITE_URL}/pricing.md`,
    "# Docs",
    ...docs,
    "# Guides",
    ...posts,
  ].join("\n\n");
  return new Response(body + "\n", {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
