import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DiscordCta } from "@/components/DiscordCta";
import { ArrowLeft, ArrowRight, Clock } from "lucide-react";
import MarketingNav from "@/components/MarketingNav";
import { MarketingFooter } from "@/components/marketing";
import { Badge } from "@/components/ui";
import { JsonLd, blogPostingSchema, breadcrumbSchema } from "@/components/JsonLd";
import { BLOG_POSTS, blogSeoTitle, getBlogPost } from "@/lib/blog-posts";

export function generateStaticParams() {
  return BLOG_POSTS.map((p) => ({ slug: p.slug }));
}

// Unknown slugs get a real 404 status (notFound() alone would stream a 200).
export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const post = getBlogPost(params.slug);
  if (!post) return { title: "Post not found — Wondeed" };
  const title = blogSeoTitle(post);
  return {
    title: { absolute: title },
    description: post.excerpt,
    alternates: { canonical: `/blog/${post.slug}` },
    // A page's openGraph replaces the root one, so the image is restated here.
    openGraph: {
      type: "article",
      title,
      description: post.excerpt,
      url: `/blog/${post.slug}`,
      publishedTime: post.published,
      modifiedTime: post.updated ?? post.published,
      images: ["/opengraph-image"],
    },
  };
}

/**
 * Blog article (brief §11). Clean reading column, prev/next navigation,
 * contextual CTA. Dates are real (see
 * BlogPost); there is no personal byline, so the author is Wondeed.
 */
const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default function BlogPostPage({ params }: { params: { slug: string } }) {
  const post = getBlogPost(params.slug);
  if (!post) notFound();

  const idx = BLOG_POSTS.findIndex((p) => p.slug === post.slug);
  const prev = idx > 0 ? BLOG_POSTS[idx - 1] : null;
  const next = idx < BLOG_POSTS.length - 1 ? BLOG_POSTS[idx + 1] : null;

  return (
    <div className="min-h-screen text-ink">
      <JsonLd data={blogPostingSchema(post)} />
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Blog", path: "/blog" },
          { name: post.title, path: `/blog/${post.slug}` },
        ])}
      />
      <MarketingNav />

      <main className="mx-auto max-w-3xl px-6 pb-24">
        <Link
          href="/blog"
          className="inline-flex min-h-[44px] items-center gap-2 pt-10 text-sm font-semibold text-ink-faint transition-colors hover:text-ink"
        >
          <ArrowLeft size={16} aria-hidden /> Back to blog
        </Link>

        <article className="mt-6">
          <div className="flex items-center gap-3">
            <Badge>{post.category}</Badge>
            <span className="flex items-center gap-1.5 text-xs text-ink-faint">
              <Clock size={13} aria-hidden /> {post.readTime}
            </span>
          </div>
          <h1 className="display mt-4 text-[clamp(2rem,6vw,3.5rem)] leading-[1.05]">
            {post.title}
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-ink-soft">{post.excerpt}</p>
          <p className="mt-4 text-xs text-ink-faint">
            By Wondeed · Published <time dateTime={post.published}>{formatDate(post.published)}</time>
            {post.updated && (
              <> · Updated <time dateTime={post.updated}>{formatDate(post.updated)}</time></>
            )}
          </p>
          <div className="mt-8 border-t border-line/10 pt-8">{post.content}</div>
        </article>

        {/* Prev / next */}
        <nav
          aria-label="More guides"
          className="mt-16 grid gap-4 border-t border-line/10 pt-8 sm:grid-cols-2"
        >
          {prev ? (
            <Link
              href={`/blog/${prev.slug}`}
              className="group rounded-card border border-line/10 bg-surface p-6 transition-colors duration-micro hover:border-ink/30"
            >
              <span className="micro-label">Previous</span>
              <span className="display mt-2 block text-lg leading-snug">{prev.title}</span>
            </Link>
          ) : (
            <span />
          )}
          {next ? (
            <Link
              href={`/blog/${next.slug}`}
              className="group rounded-card border border-line/10 bg-surface p-6 text-right transition-colors duration-micro hover:border-ink/30"
            >
              <span className="micro-label">Next</span>
              <span className="display mt-2 block text-lg leading-snug">{next.title}</span>
            </Link>
          ) : (
            <span />
          )}
        </nav>

        {/* Contextual CTA */}
        <div className="mt-12 rounded-card bg-black p-8 text-center text-white md:p-10">
          <h2 className="display text-2xl text-white md:text-3xl">
            Ready to put this into practice?
          </h2>
          <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-white/60">
            Join free, pick a campaign, and post your first clip.
          </p>
          <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/login"
              className="glass-btn-primary glass-light inline-flex min-h-[44px] px-7 py-3 text-sm"
            >
              Start clipping <ArrowRight size={16} aria-hidden />
            </Link>
            <DiscordCta className="glass-btn on-dark min-h-[44px] px-7 py-3 text-sm text-white" iconSize={16} />
          </div>
        </div>
      </main>

      <MarketingFooter />
    </div>
  );
}
