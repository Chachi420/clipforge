import type { Metadata } from "next";
import Link from "next/link";
import MarketingNav from "@/components/MarketingNav";
import { MarketingFooter } from "@/components/marketing";
import { EarningsCalculator } from "@/components/EarningsCalculator";
import { GuideLinks } from "@/components/GuideLinks";
import { JsonLd, breadcrumbSchema } from "@/components/JsonLd";

const TITLE = "Clipping Earnings Calculator: Views to Money | Wondeed";
const DESCRIPTION =
  "Work out what clipping pays: views per clip × the campaign's rate per 100K views × clips a month. Free, no sign-up.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/tools/clipping-earnings-calculator" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/tools/clipping-earnings-calculator", images: ["/opengraph-image"] },
};

/**
 * Standalone calculator page, so it can rank for calculator searches and be
 * linked to. Copy rule: the rate is an example the reader picks, never a
 * promise; every fact here must match the product (see site-facts).
 */
export default function EarningsCalculatorPage() {
  return (
    <div className="min-h-screen text-ink">
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Clipping earnings calculator", path: "/tools/clipping-earnings-calculator" },
        ])}
      />
      <MarketingNav />

      <main className="mx-auto max-w-site px-6 py-14 md:py-20">
        <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
          <div>
            <h1 className="display text-[clamp(2.5rem,7vw,4.5rem)] leading-[0.95]">Clipping earnings calculator</h1>
            <p className="mt-4 max-w-xl text-lg leading-relaxed text-ink-soft">
              Clipping pays per view. On Wondeed, your earnings are your verified views divided by 100,000, times the
              campaign&apos;s rate per 100K views. Move the sliders to see what a month could look like.
            </p>

            <h2 className="display mt-10 text-2xl">How the math works</h2>
            <p className="mt-3 max-w-xl leading-relaxed text-ink-soft">
              Earnings = views ÷ 100,000 × rate per 100K views. For example, 20 clips a month that each get 25,000 views,
              at an example rate of $10 per 100K views, earn 20 × $2.50 = $50.
            </p>

            <h2 className="display mt-10 text-2xl">What changes the real number</h2>
            <ul className="mt-3 max-w-xl list-disc space-y-2 pl-5 leading-relaxed text-ink-soft">
              <li>Each campaign sets its own rate, and you see it before you join.</li>
              <li>Some campaigns set a minimum number of views a post needs before it earns.</li>
              <li>Only verified views count, and a campaign stops paying when its budget runs out.</li>
              <li>Wondeed takes no platform fee, so you earn the full rate.</li>
              <li>You can request a payout once you have $10, by UPI, PayPal or crypto.</li>
            </ul>

            <p className="mt-8">
              <Link href="/campaigns" className="font-semibold text-ink underline underline-offset-2">
                See the live campaigns
              </Link>
            </p>
          </div>

          <div>
            <EarningsCalculator />
          </div>
        </div>
      </main>

      <GuideLinks
        title="Earning guides"
        slugs={["how-much-do-clippers-make", "how-to-become-a-clipper", "get-paid-for-clipping-upi-paypal-crypto", "best-editing-tools-for-clippers"]}
      />

      <MarketingFooter />
    </div>
  );
}
