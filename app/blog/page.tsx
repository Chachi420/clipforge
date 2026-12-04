"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";
import MarketingNav from "@/components/MarketingNav";
import { MarketingFooter } from "@/components/marketing";
import { Card, Badge } from "@/components/ui";
import { BLOG_POSTS, BLOG_CATEGORIES } from "@/lib/blog-posts";

/**
 * Blog index (brief §11). One honest H1: "Blog". Category chips filter
 * the list. Cards show title, excerpt, category, reading time — no fake
 * dates or author avatars.
 */
export default function BlogIndex() {
  const [filter, setFilter] = useState<string>("All");
  const posts =
    filter === "All" ? BLOG_POSTS : BLOG_POSTS.filter((p) => p.category === filter);

  return (
    <div className="min-h-screen text-ink">
      <MarketingNav />

      <main className="mx-auto max-w-site px-6 pb-24">
        {/* Title left, the "start here" guide right — no empty half. */}
        <header className="grid items-end gap-8 py-14 md:py-20 lg:grid-cols-2 lg:gap-16">
          <div>
            <h1 className="display text-[clamp(2.75rem,8vw,5.5rem)] leading-[0.95]">Blog</h1>
            <p className="mt-4 max-w-xl text-lg leading-relaxed text-ink-soft">
              Clipping guides and playbooks — how to earn more per clip, and how
              the marketplace works.
            </p>
            <p className="micro-label mt-6">
              {BLOG_POSTS.length} guides · {BLOG_CATEGORIES.length} topics
            </p>
          </div>
          {BLOG_POSTS[0] && (
            <Link href={`/blog/${BLOG_POSTS[0].slug}`} className="group block">
              <Card className="p-7 transition-colors duration-micro hover:border-ink/30 md:p-8">
                <span className="micro-label">Start here</span>
                <h2 className="display mt-3 text-2xl leading-snug md:text-3xl">{BLOG_POSTS[0].title}</h2>
                <p className="mt-3 leading-relaxed text-ink-soft">{BLOG_POSTS[0].excerpt}</p>
                <span className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-ink">
                  Read the guide
                  <ArrowRight size={16} aria-hidden className="transition-transform duration-micro group-hover:translate-x-0.5" />
                </span>
              </Card>
            </Link>
          )}
        </header>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by category">
          {["All", ...BLOG_CATEGORIES].map((c) => (
            <button
              key={c}
              onClick={() => setFilter(c)}
              aria-pressed={filter === c}
              className="glass-chip min-h-[44px] rounded-full px-4 py-2 text-sm font-semibold"
            >
              {c}
            </button>
          ))}
        </div>

        <div className="mt-8 grid gap-5 md:grid-cols-2">
          {posts.map((post) => (
            <Link key={post.slug} href={`/blog/${post.slug}`}>
              <Card className="group flex h-full flex-col p-8 transition-colors duration-micro hover:border-ink/30">
                <div className="flex items-center gap-3">
                  <Badge>{post.category}</Badge>
                  <span className="flex items-center gap-1.5 text-xs text-ink-faint">
                    <Clock size={13} aria-hidden /> {post.readTime}
                  </span>
                </div>
                <h2 className="display mt-4 text-2xl leading-snug">
                  {post.title}
                </h2>
                <p className="mt-3 flex-1 leading-relaxed text-ink-soft">{post.excerpt}</p>
                <span className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-ink">
                  Read guide <ArrowRight size={16} aria-hidden />
                </span>
              </Card>
            </Link>
          ))}
        </div>

        {posts.length === 0 && (
          <p className="mt-8 text-ink-faint">No posts in this category yet.</p>
        )}
      </main>

      <MarketingFooter />
    </div>
  );
}
