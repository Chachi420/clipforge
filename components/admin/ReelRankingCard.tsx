"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, PlatformDot } from "@/components/ui";
import { call } from "@/lib/action-result";
import { setRandomiser } from "@/lib/reel-actions";
import { formatCompact } from "@/lib/format";
import { safeHref } from "@/lib/safe-url";
import type { ReelClipRankRow, ReelRankRow } from "@/lib/reel-types";

type Ranking = { reels: ReelRankRow[]; clips: ReelClipRankRow[] };

/** Makes Excel read names as UTF-8. */
const BYTE_ORDER_MARK = "\ufeff";

/** A quoted cell. A leading = + - @ would run as a formula in a spreadsheet. */
function cell(value: string | number | null): string {
  const s = String(value ?? "");
  const safe = /^[=+\-@\t\r\n]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, header: string[], rows: (string | number | null)[][]) {
  const csv = [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([BYTE_ORDER_MARK, csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function ExtLink({ url, label }: { url: string; label?: string }) {
  const href = safeHref(url);
  if (!href) return <span className="text-ink-faint">{url || "—"}</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="break-all text-ink underline underline-offset-2 hover:text-ink-soft">
      {label ?? url}
    </a>
  );
}

const TH = "px-4 py-3";
const HEAD_ROW = "border-b border-line/10 bg-ink/[0.03] text-xs sm:text-[11px] uppercase tracking-wider text-ink-faint";

function CsvButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="min-h-[44px] rounded-full px-3 text-sm font-medium text-ink transition-colors hover:bg-ink/5 disabled:opacity-40"
    >
      Download CSV
    </button>
  );
}

/** Admin only: randomiser switch, reel counts, and reels/clips ranked by approved views. */
export default function ReelRankingCard({
  campaignId,
  slug,
  enabled,
  counts,
  countsError,
  ranking,
  rankingError,
}: {
  campaignId: string;
  slug: string;
  enabled: boolean;
  counts: { total: number; held: number } | null;
  countsError: string | null;
  ranking: Ranking | null;
  rankingError: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    if (enabled) {
      const held = counts ? `${counts.held} reel${counts.held === 1 ? " is" : "s are"} held by clippers right now. ` : "";
      const ok = window.confirm(
        `Turn off the randomiser? ${held}Every held reel will be released, and clippers will stop getting reels on this campaign.`
      );
      if (!ok) return;
    }
    setBusy(true);
    setError(null);
    try {
      await call(setRandomiser(campaignId, !enabled));
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't change the randomiser.");
    } finally {
      setBusy(false);
    }
  }

  const reels = ranking?.reels ?? [];
  const clips = ranking?.clips ?? [];

  return (
    <section className="space-y-3">
      <h2 className="display text-xl">Reels</h2>

      <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="max-w-xl">
          <div className="flex items-center gap-2">
            <span className="text-base font-semibold text-ink">Randomiser</span>
            <Badge tone={enabled ? "green" : undefined}>{enabled ? "On" : "Off"}</Badge>
          </div>
          <p className="mt-1 text-sm text-ink-soft">
            {counts
              ? `${counts.total} reel${counts.total === 1 ? "" : "s"} uploaded by the brand · ${counts.held} held by clippers now.`
              : `Reel counts unavailable${countsError ? `: ${countsError}` : "."}`}
          </p>
          <p className="mt-1 text-xs text-ink-faint">Only the brand can upload reels. Turning it off releases every held reel.</p>
          {error && <p role="alert" className="mt-3 text-sm text-status-error">{error}</p>}
        </div>
        <Button onClick={toggle} disabled={busy}>
          {busy ? "Saving…" : enabled ? "Turn off randomiser" : "Turn on randomiser"}
        </Button>
      </Card>

      {rankingError && <p role="alert" className="text-sm text-status-error">Couldn&apos;t load the ranking: {rankingError}</p>}

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 pt-3">
          <h3 className="text-base font-semibold text-ink">Clips by views ({clips.length})</h3>
          <CsvButton
            disabled={clips.length === 0}
            onClick={() =>
              downloadCsv(
                `${slug}-reel-clips.csv`,
                ["Rank", "Views", "Clipper", "Platform", "Post link", "Reel (Drive link)"],
                clips.map((c, i) => [i + 1, c.views, c.clipper, c.platform, c.postUrl, c.driveUrl])
              )
            }
          />
        </div>
        {clips.length === 0 ? (
          <p className="px-4 pb-4 pt-2 text-sm text-ink-soft">No approved clips from reels yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className={HEAD_ROW}>
                  <th className={TH}>#</th>
                  <th className={`${TH} text-right`}>Views</th>
                  <th className={TH}>Clipper</th>
                  <th className={TH}>Platform</th>
                  <th className={TH}>Post</th>
                  <th className={TH}>Reel</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/10">
                {clips.map((c, i) => (
                  <tr key={c.clipId} className="align-top transition hover:bg-ink/[0.03]">
                    <td className={`${TH} text-ink-faint`}>{i + 1}</td>
                    <td className={`${TH} text-right font-semibold text-ink`}>{formatCompact(c.views)}</td>
                    <td className={`${TH} text-ink`}>{c.clipper}</td>
                    <td className={TH}>
                      <span className="inline-flex items-center gap-1.5 capitalize text-ink-soft">
                        <PlatformDot platform={c.platform} />
                        {c.platform}
                      </span>
                    </td>
                    <td className={`${TH} max-w-xs`}><ExtLink url={c.postUrl} /></td>
                    <td className={`${TH} max-w-xs`}><ExtLink url={c.driveUrl} label="Drive link" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 pt-3">
          <h3 className="text-base font-semibold text-ink">Reels by total views ({reels.length})</h3>
          <CsvButton
            disabled={reels.length === 0}
            onClick={() =>
              downloadCsv(
                `${slug}-reels.csv`,
                ["Rank", "Views", "Approved clips", "Title", "Drive link"],
                reels.map((r, i) => [i + 1, r.views, r.clips, r.title, r.driveUrl])
              )
            }
          />
        </div>
        {reels.length === 0 ? (
          <p className="px-4 pb-4 pt-2 text-sm text-ink-soft">No approved clips from reels yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className={HEAD_ROW}>
                  <th className={TH}>#</th>
                  <th className={`${TH} text-right`}>Views</th>
                  <th className={`${TH} text-right`}>Clips</th>
                  <th className={TH}>Reel</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/10">
                {reels.map((r, i) => (
                  <tr key={r.reelId} className="align-top transition hover:bg-ink/[0.03]">
                    <td className={`${TH} text-ink-faint`}>{i + 1}</td>
                    <td className={`${TH} text-right font-semibold text-ink`}>{formatCompact(r.views)}</td>
                    <td className={`${TH} text-right text-ink-soft`}>{r.clips}</td>
                    <td className={`${TH} max-w-md`}>
                      {r.title && <div className="font-medium text-ink">{r.title}</div>}
                      <ExtLink url={r.driveUrl} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </section>
  );
}
