import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Card } from "@/components/ui";
import { getBlogPost } from "@/lib/blog-posts";

/**
 * A row of guide links for marketing pages. Blog posts were reachable only
 * from /blog and each other; links from the pages people actually land on
 * help readers and tell search engines the guides matter.
 */
export function GuideLinks({ title = "Guides", slugs }: { title?: string; slugs: string[] }) {
  const posts = slugs.flatMap((s) => {
    const post = getBlogPost(s);
    return post ? [post] : [];
  });
  if (posts.length === 0) return null;
  return (
    <section aria-labelledby="guide-links" className="mx-auto max-w-site px-6 py-12 md:py-16">
      <div className="flex items-end justify-between gap-4">
        <h2 id="guide-links" className="display text-3xl md:text-4xl">{title}</h2>
        <Link href="/blog" className="text-sm font-semibold text-ink underline-offset-2 hover:underline">
          All guides
        </Link>
      </div>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2">
        {posts.map((post) => (
          <li key={post.slug}>
            <Link href={`/blog/${post.slug}`} className="group block h-full">
              <Card className="h-full p-5 transition-colors duration-micro group-hover:border-ink/30 md:p-6">
                <h3 className="font-semibold leading-snug text-ink">{post.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">{post.excerpt}</p>
                <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
                  Read <ArrowRight size={14} aria-hidden className="transition-transform duration-micro group-hover:translate-x-0.5" />
                </span>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
