"use client";
import { safeHref } from "@/lib/safe-url";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import LocalTime from "@/components/LocalTime";
import WarmLink from "@/components/WarmLink";
import { useRouter } from "next/navigation";
import { BadgeCheck, Search } from "lucide-react";
import { Badge, Button, Card, Dialog, EmptyState, inputCls } from "./ui";
import { PLATFORM_LABELS, type Clip, type Platform, type TrackingStatus } from "@/lib/types";
import { formatViewCap } from "@/lib/view-cap";
import { APPROVED_STATUSES, CLIP_STATUS, reviewPromise, reviewReason } from "@/lib/clip-status";
import { matchesQuery, showFilters, summarizeClips } from "@/lib/clips-overview";
import { formatCompact, formatMoneyExact } from "@/lib/format";
import { deleteClip } from "@/lib/actions";
import { call } from "@/lib/action-result";

const PAGE_SIZE = 20;
// The post's page couldn't be read; the admin fills it in during review.
const NO_HANDLE = "Page not read yet";

const SORTS = [
  { v: "newest", l: "Newest" },
  { v: "views", l: "Most views" },
  { v: "payout", l: "Most earned" },
] as const;
type SortKey = (typeof SORTS)[number]["v"];

const STATUS_KEYS = Object.keys(CLIP_STATUS) as TrackingStatus[];

function StatusBadge({ status, maxReached }: { status: TrackingStatus; maxReached?: number | null }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge tone={CLIP_STATUS[status].tone}>
        {status === "tracking" && <BadgeCheck size={12} className="mr-1" aria-hidden />}
        {CLIP_STATUS[status].label}
      </Badge>
      {maxReached ? <Badge tone="blue">Max reached · {formatViewCap(maxReached)}</Badge> : null}
    </span>
  );
}

function chip(active: boolean) {
  return `min-h-[44px] rounded-full px-3.5 py-2 text-sm font-medium ${active ? "glass-chip is-active" : "glass-chip"}`;
}

/** "—" when the balance couldn't be read, which is not the same as $0. */
const earnedText = (c: Clip) => (c.earned == null ? "—" : formatMoneyExact(c.earned));
/** Views count once a clip has been approved; before that they are not ours to show. */
const counted = (c: Clip) => APPROVED_STATUSES.includes(c.trackingStatus);

interface Props {
  clips: Clip[];
  initialOpenId?: string | null;
  /** From the Clips page's `?status=`: start with these statuses selected. */
  initialStatuses?: TrackingStatus[];
  /** clip id → what to know about it, shown under its row. */
  notes: Record<string, string>;
  /** campaign id → name. Given on the Clips page; a campaign's own page leaves it out. */
  campaignNames?: Record<string, string>;
  /** Shown when there are no clips at all. */
  emptyAction?: ReactNode;
}

export function ClipTable({ clips, initialOpenId = null, initialStatuses = [], notes, campaignNames, emptyAction }: Props) {
  const [query, setQuery] = useState("");
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [statuses, setStatuses] = useState<TrackingStatus[]>(initialStatuses);
  const [sort, setSort] = useState<SortKey>("newest");
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<string | null>(initialOpenId);
  const summary = useMemo(() => summarizeClips(clips), [clips]);

  // Opened from a link: drop ?status= so a reload starts clean.
  useEffect(() => {
    if (initialStatuses.length) window.history.replaceState(null, "", window.location.pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function closeClip() {
    setOpenId(null);
    // Opened from a link: drop ?clip= so a reload doesn't open it again.
    if (initialOpenId) window.history.replaceState(null, "", window.location.pathname);
  }

  const filtered = useMemo(() => {
    let out = clips.filter((c) => matchesQuery(c, campaignNames?.[c.campaignId], query));
    if (platforms.length) out = out.filter((c) => platforms.includes(c.platform));
    if (statuses.length) out = out.filter((c) => statuses.includes(c.trackingStatus));
    switch (sort) {
      case "views": out = [...out].sort((a, b) => (counted(b) ? b.views : 0) - (counted(a) ? a.views : 0)); break;
      case "payout": out = [...out].sort((a, b) => (b.earned ?? 0) - (a.earned ?? 0)); break;
      case "newest": out = [...out].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)); break;
    }
    return out;
  }, [clips, campaignNames, query, platforms, statuses, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageClips = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const open = clips.find((c) => c.id === openId);

  const filtersActive = query.trim() !== "" || platforms.length > 0 || statuses.length > 0;
  const filtersShown = showFilters(clips.length, filtersActive);

  function resetPage() { setPage(0); }
  function togglePlatform(p: Platform) {
    setPlatforms((xs) => (xs.includes(p) ? xs.filter((x) => x !== p) : [...xs, p]));
    resetPage();
  }
  function toggleStatus(s: TrackingStatus) {
    setStatuses((xs) => (xs.includes(s) ? xs.filter((x) => x !== s) : [...xs, s]));
    resetPage();
  }
  function clearFilters() {
    setQuery(""); setPlatforms([]); setStatuses([]); resetPage();
  }

  return (
    <>
      <Card className="p-4">
        <div className={!filtersShown ? "hidden" : "flex flex-wrap items-end gap-x-6 gap-y-4"}>
          <div className="relative">
            <label htmlFor="clip-search" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-faint">
              Search
            </label>
            <Search size={15} className="pointer-events-none absolute left-3.5 top-[38px] text-ink-faint" aria-hidden />
            <input
              id="clip-search"
              value={query}
              onChange={(e) => { setQuery(e.target.value); resetPage(); }}
              placeholder={campaignNames ? "Account or campaign…" : "Account…"}
              className={`${inputCls} pl-9 sm:w-60`}
            />
          </div>
          <div>
            <label htmlFor="clip-sort" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-faint">Sort by</label>
            <select
              id="clip-sort"
              className={inputCls}
              value={sort}
              onChange={(e) => { setSort(e.target.value as SortKey); resetPage(); }}
            >
              {SORTS.map((s) => (
                <option key={s.v} value={s.v}>{s.l}</option>
              ))}
            </select>
          </div>
          {summary.platforms.length > 1 && (
            <fieldset>
              <legend className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-faint">Platform</legend>
              <div className="flex flex-wrap gap-2">
                {summary.platforms.map((p) => (
                  <button key={p} type="button" onClick={() => togglePlatform(p)}
                    aria-pressed={platforms.includes(p)} className={chip(platforms.includes(p))}>
                    {PLATFORM_LABELS[p]}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <fieldset>
            <legend className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-faint">Status</legend>
            <div className="flex flex-wrap gap-2">
              {STATUS_KEYS.map((s) => (
                <button key={s} type="button" onClick={() => toggleStatus(s)}
                  aria-pressed={statuses.includes(s)} className={chip(statuses.includes(s))}>
                  {CLIP_STATUS[s].label} <span className="tnum text-ink-faint">{summary.byStatus[s]}</span>
                </button>
              ))}
            </div>
          </fieldset>
          {filtersActive && (
            <Button variant="ghost" onClick={clearFilters}>Clear filters</Button>
          )}
        </div>

        {filtered.length === 0 ? (
          <div className={filtersShown ? "mt-4" : ""}>
            <EmptyState
              title={filtersActive ? "No clips match these filters" : "No clips yet"}
              body={filtersActive
                ? "Try a different search or clear the filters to see all your clips."
                : "Upload your first clip to start tracking views and earnings."}
              action={filtersActive ? <Button variant="outline" onClick={clearFilters}>Clear filters</Button> : emptyAction}
            />
          </div>
        ) : (
          <>
            <div className={filtersShown ? "mt-4" : ""}>
              <ClipRows clips={pageClips} notes={notes} campaignNames={campaignNames} onOpen={setOpenId} />
            </div>
            {totalPages > 1 && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line/10 pt-4">
                <p className="tnum text-sm text-ink-faint">
                  {safePage * PAGE_SIZE + 1}–{Math.min(filtered.length, safePage * PAGE_SIZE + PAGE_SIZE)} of {filtered.length} clips
                </p>
                <div className="flex items-center gap-2">
                  <Button variant="outline" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={safePage === 0}>
                    Previous
                  </Button>
                  <span className="tnum text-sm text-ink-faint">Page {safePage + 1} of {totalPages}</span>
                  <Button variant="outline" onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))} disabled={safePage === totalPages - 1}>
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>

      {open && <ClipDetailDialog clip={open} campaignName={campaignNames?.[open.campaignId]} onClose={closeClip} />}
    </>
  );
}

function ClipRows({ clips, notes, campaignNames, onOpen }: {
  clips: Clip[];
  notes: Record<string, string>;
  campaignNames?: Record<string, string>;
  onOpen: (id: string) => void;
}) {
  const name = (c: Clip) => c.accountHandle || NO_HANDLE;
  const views = (c: Clip) => (c.trackingStatus === "pending_review" ? "Not counted yet" : c.trackingStatus === "not_tracking" ? "Not counted" : formatCompact(c.views));
  const when = (c: Clip) => (
    <>
      {PLATFORM_LABELS[c.platform]}, <LocalTime iso={c.submittedAt} to="day" />
      {campaignNames?.[c.campaignId] && `, ${campaignNames[c.campaignId]}`}
    </>
  );
  const note = (c: Clip) =>
    notes[c.id] && (
      <span className={`block break-words ${c.trackingStatus === "flagged" ? "text-status-error" : "text-ink-faint"}`}>
        {notes[c.id]}
      </span>
    );
  return (
    <>
      <table className="hidden w-full text-left text-sm md:table">
        <thead>
          <tr className="border-b border-line/10 text-ink-faint">
            <th scope="col" className="pb-2.5 font-medium">Clip</th>
            <th scope="col" className="pb-2.5 font-medium">Status</th>
            <th scope="col" className="pb-2.5 text-right font-medium">Views</th>
            <th scope="col" className="pb-2.5 text-right font-medium">Likes</th>
            <th scope="col" className="pb-2.5 text-right font-medium">Earned</th>
          </tr>
        </thead>
        <tbody>
          {clips.map((c) => (
            <tr key={c.id} onClick={() => onOpen(c.id)}
              className="cursor-pointer border-b border-line/10 transition-colors duration-micro last:border-0 hover:bg-ink/[0.03]">
              <th scope="row" className="py-3 pr-4 font-normal">
                <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(c.id); }} className="block text-base font-semibold text-ink underline-offset-4 hover:underline">
                  {name(c)}
                </button>
                <span className="block break-words text-ink-faint">{when(c)}</span>
                {note(c)}
              </th>
              <td className="py-3 pr-4"><StatusBadge status={c.trackingStatus} maxReached={c.maxReached} /></td>
              <td className="tnum py-3 text-right text-ink">{views(c)}</td>
              <td className="tnum py-3 pl-4 text-right text-ink-soft">{counted(c) ? formatCompact(c.likes) : "—"}</td>
              <td className="tnum py-3 pl-4 text-right text-base font-semibold text-ink">{earnedText(c)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="divide-y divide-line/10 md:hidden">
        {clips.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => onOpen(c.id)} className="block min-h-[44px] w-full space-y-1.5 py-3.5 text-left text-sm text-ink-soft">
              <span className="flex items-baseline justify-between gap-3 text-base font-semibold text-ink">
                <span className="min-w-0 truncate">{name(c)}</span>
                <span className="tnum">{earnedText(c)}</span>
              </span>
              <span className="block break-words">{when(c)}</span>
              <span className="flex items-center justify-between gap-3">
                <StatusBadge status={c.trackingStatus} maxReached={c.maxReached} />
                <span className="tnum">{counted(c) ? `${formatCompact(c.views)} views, ${formatCompact(c.likes)} likes` : views(c)}</span>
              </span>
              {note(c)}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function ClipDetailDialog({ clip, campaignName, onClose }: { clip: Clip; campaignName?: string; onClose: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const router = useRouter();
  // Same rule as deleteClip (lib/actions.ts): never a clip that has earned.
  const canDelete = (clip.trackingStatus === "pending_review" || clip.trackingStatus === "not_tracking") && !(clip.payout > 0);
  // A clip turned down with no reason saved still says so, and where to ask.
  const reason = reviewReason(clip.trackingStatus, clip.reviewNote)
    ?? (clip.trackingStatus === "not_tracking" ? { title: "Why it wasn't approved", body: "No reason was saved for this clip." } : null);

  async function handleDelete() {
    setDeleting(true);
    setDeleteError(null);
    try {
      await call(deleteClip(clip.id));
      onClose();
      router.refresh();
    } catch (e: any) {
      setDeleteError(e.message ?? "Could not delete clip.");
      setDeleting(false);
    }
  }

  return (
    <Dialog title="Clip details" subtitle={[`${PLATFORM_LABELS[clip.platform]} post`, clip.accountHandle || NO_HANDLE, campaignName].filter(Boolean).join(" · ")} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        {[
          ["Earned", earnedText(clip)], ["Views", counted(clip) ? formatCompact(clip.views) : clip.trackingStatus === "pending_review" ? "Not counted yet" : "Not counted"],
          ["Likes", formatCompact(clip.likes)], ["Comments", formatCompact(clip.comments)],
          ["Engagement", `${clip.engagementPct}%`],
        ].map(([l, v], i) => (
          <div key={l} className={`rounded-card border border-line/10 p-4 ${i === 4 ? "col-span-2" : ""}`}>
            <div className="text-xs sm:text-[11px] uppercase tracking-wider text-ink-faint">{l}</div>
            <div className="tnum mt-1 text-xl font-bold text-ink">{v}</div>
          </div>
        ))}
        <div className="col-span-2 rounded-card border border-line/10 p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-ink-soft">Status</span>
            <StatusBadge status={clip.trackingStatus} maxReached={clip.maxReached} />
          </div>
          <div className="tnum mt-2 text-xs text-ink-faint">Submitted <LocalTime iso={clip.submittedAt} to="day" /></div>
          {clip.trackingStatus === "pending_review" && (
            <p className="mt-3 text-sm text-ink-soft">{reviewPromise(1)}</p>
          )}
          {clip.maxReached ? (
            <p className="mt-3 text-sm text-ink-soft">
              This post is paid for its first {formatViewCap(clip.maxReached)} views. Views above that earn nothing, though they still show here.
            </p>
          ) : null}
          {clip.trackingStatus === "tracking" && clip.earned === 0 && (
            <p className="mt-3 text-sm text-ink-soft">
              Nothing earned yet. Views are checked once a day, and some campaigns only pay once a clip passes their minimum views.
            </p>
          )}
          {clip.trackingStatus === "flagged" && (clip.earned ?? 0) > 0 && (
            <p className="mt-3 text-sm text-ink-soft">The amount earned was requested or paid before this clip was flagged.</p>
          )}
          {reason && (
            <div
              className={`mt-3 rounded-card border px-3 py-2.5 text-sm ${
                clip.trackingStatus === "flagged"
                  ? "border-status-error/25 bg-status-error/10"
                  : "border-line/10 bg-ink/[0.03]"
              }`}
            >
              <p className={`font-semibold ${clip.trackingStatus === "flagged" ? "text-status-error" : "text-ink"}`}>{reason.title}</p>
              <p className="mt-0.5 break-words text-ink-soft">{reason.body}</p>
              <WarmLink href="/dashboard/support" className="mt-1.5 inline-flex min-h-[44px] items-center font-semibold text-ink underline underline-offset-2">
                Ask support
              </WarmLink>
            </div>
          )}
          {deleteError && (
            <p role="alert" className="mt-3 rounded-card border border-status-error/25 bg-status-error/10 px-3 py-2 text-sm text-status-error">
              {deleteError}
            </p>
          )}
          {confirming && (
            <p className="mt-3 text-sm text-ink">Delete this clip? We will stop checking it on Wondeed. Your post stays online.</p>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <a href={safeHref(clip.postUrl)} target="_blank" rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center text-sm font-semibold text-ink-soft hover:text-ink hover:underline">
              Open post
            </a>
            {canDelete && (confirming ? (
              <span className="flex items-center gap-2">
                <Button variant="outline" onClick={handleDelete} disabled={deleting}>
                  {deleting ? "Deleting…" : "Yes, delete"}
                </Button>
                <Button variant="ghost" onClick={() => setConfirming(false)} disabled={deleting}>Keep clip</Button>
              </span>
            ) : (
              <Button variant="outline" onClick={() => setConfirming(true)}>Delete clip</Button>
            ))}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
