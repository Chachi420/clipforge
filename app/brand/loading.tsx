import LoadingTimeout from "../loading-timeout";

// Shown inside the brand shell (sidebar stays) while a page's server data
// loads, like app/dashboard/loading.tsx.
//
// There is deliberately no app/loading.tsx. In Next 14.2 a loading boundary
// above a layout comes back missing in server-action responses, so its
// <Suspense> turns into a Fragment and React remounts everything below: a
// save in brand campaign Settings closed the tab and wiped "Settings saved."
// (#46). A boundary inside the layout, like this one, is not affected.
export default function BrandLoading() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-8 sm:py-8" aria-busy="true" aria-label="Loading">
      <div className="h-7 w-48 animate-pulse rounded-lg bg-ink/10" />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl bg-ink/5" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-2xl bg-ink/5" />
      <LoadingTimeout />
    </div>
  );
}
