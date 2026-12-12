import type { Metadata } from "next";
import Link from "next/link";
import MarketingNav from "@/components/MarketingNav";
import { MarketingFooter } from "@/components/marketing";

export const metadata: Metadata = { title: "Page not found — Wondeed" };

export default function NotFound() {
  return (
    <div className="min-h-screen text-ink">
      <MarketingNav />
      <main className="mx-auto max-w-3xl px-6 py-24 text-center">
        <h1 className="display text-3xl">Page not found</h1>
        <p className="mt-4 text-ink-soft">
          That page has moved or never existed. Try the{" "}
          <Link href="/" className="font-semibold text-ink underline underline-offset-4">home page</Link>,{" "}
          <Link href="/docs" className="font-semibold text-ink underline underline-offset-4">docs</Link> or{" "}
          <Link href="/blog" className="font-semibold text-ink underline underline-offset-4">blog</Link>.
        </p>
      </main>
      <MarketingFooter />
    </div>
  );
}
