// Shown inside the admin shell (header stays) while a page's data loads, so a
// tab click responds at once instead of waiting for the whole server render.
// Inside the layout on purpose: a root app/loading.tsx remounts client state
// after server actions (#46); see app/brand/loading.tsx.
export default function AdminLoading() {
  return (
    <div className="space-y-6 px-4 py-6 sm:px-8 sm:py-8" aria-busy="true" aria-label="Loading">
      <div className="h-8 w-56 animate-pulse rounded-lg bg-ink/10" />
      <div className="h-4 w-80 max-w-full animate-pulse rounded bg-ink/5" />
      <div className="h-72 animate-pulse rounded-2xl bg-ink/5" />
    </div>
  );
}
