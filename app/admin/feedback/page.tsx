import Link from "next/link";
import { getAdminFeedback } from "@/lib/admin-actions";
import FeedbackTriage from "@/components/admin/FeedbackTriage";

export const dynamic = "force-dynamic";

const FILTERS = [
  { value: "new", label: "New" },
  { value: "planned", label: "Planned" },
  { value: "done", label: "Shipped" },
  { value: "closed", label: "Closed" },
  { value: "all", label: "All" },
];

export default async function AdminFeedbackPage({ searchParams }: { searchParams?: { status?: string } }) {
  const status = FILTERS.some((f) => f.value === searchParams?.status) ? searchParams!.status! : "new";
  const items = await getAdminFeedback(status);
  return (
    <div className="space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      <div>
        <h1 className="display text-3xl">Feedback</h1>
        <p className="mt-1 text-sm text-ink-soft">
          What clippers and brands want changed. Marking an item planned, shipped or closed notifies the person who sent it.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.value}
            href={`/admin/feedback?status=${f.value}`}
            className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              f.value === status ? "bg-ink text-paper" : "border border-line/20 text-ink-soft hover:text-ink"
            }`}
          >
            {f.label}
          </Link>
        ))}
      </div>
      <FeedbackTriage items={items} />
    </div>
  );
}
