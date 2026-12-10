import FeedbackPanel from "@/components/FeedbackPanel";
import { requireBrand } from "@/lib/brand-actions";
import { getMyFeedback } from "@/lib/feedback-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Feedback — Wondeed for Brands" };

export default async function BrandFeedbackPage() {
  await requireBrand();
  const items = await getMyFeedback().catch(() => []);
  return (
    <div className="space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      <div>
        <h1 className="display text-3xl">Feedback</h1>
        <p className="mt-1 text-sm text-ink-soft">Tell us what to build, change or fix for brands.</p>
      </div>
      <FeedbackPanel initial={items} audience="brand" />
    </div>
  );
}
