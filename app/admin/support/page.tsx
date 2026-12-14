import Link from "next/link";
import { getAdminFeedback } from "@/lib/admin-actions";
import FeedbackTriage from "@/components/admin/FeedbackTriage";

export const dynamic = "force-dynamic";

const FILTERS = [
  { value: "new", label: "New" },
  { value: "planned", label: "In progress" },
  { value: "done", label: "Resolved" },
  { value: "closed", label: "Closed" },
  { value: "all", label: "All" },
];

export default async function AdminSupportPage({ searchParams }: { searchParams?: { status?: string } }) {
  const status = FILTERS.some((f) => f.value === searchParams?.status) ? searchParams!.status! : "new";
  const items = await getAdminFeedback(status);
  return (
    <div className="space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      <div>
        <h1 className="display text-3xl">Support</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Questions, problems and ideas from clippers and brands. The sender is notified when you reply or change the status.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.value}
            href={`/admin/support?status=${f.value}`}
            className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              f.value === status ? "bg-ink text-paper" : "border border-line/20 text-ink-soft hover:text-ink"
            }`}
          >
            {f.label}
          </Link>
        ))}
      </div>
      {items ? (
        <FeedbackTriage items={items} />
      ) : (
        <p role="alert" className="text-sm text-status-error">
          We couldn&apos;t load support requests, so some may be waiting. Refresh the page to try again.
        </p>
      )}
    </div>
  );
}
