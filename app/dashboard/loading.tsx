// Shown inside the dashboard shell (sidebar stays) while a page's server
// data loads. Also caps link prefetches here, so hovering the nav no longer
// renders every page in full.
export default function DashboardLoading() {
  return (
    <div className="space-y-6 px-4 py-6 sm:px-8 sm:py-8" aria-busy="true" aria-label="Loading">
      <div className="h-7 w-48 animate-pulse rounded-lg bg-ink/10" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl bg-ink/5" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-2xl bg-ink/5" />
    </div>
  );
}
