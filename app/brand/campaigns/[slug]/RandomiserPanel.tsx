"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Button, Card } from "@/components/ui";
import { getReelCounts, setRandomiser, uploadReels } from "@/lib/reel-actions";
import type { ReelUploadResult } from "@/lib/reel-types";
import { call } from "@/lib/action-result";

const MAX_CSV_BYTES = 1024 * 1024;
const PREVIEW_ROWS = 5;
const EXAMPLE_CSV =
  "drive_link,title\nhttps://drive.google.com/file/d/EXAMPLE_ID_1/view,Launch teaser\nhttps://drive.google.com/file/d/EXAMPLE_ID_2/view,\n";
const EXAMPLE_HREF = `data:text/csv;charset=utf-8,${encodeURIComponent(EXAMPLE_CSV)}`;

type Counts = { total: number; held: number };
type Message = { tone: "ok" | "err"; text: string };

/** Preview only (the server parses for real): first rows as [link, title], header skipped. */
function previewRows(text: string): string[][] {
  const rows = text
    .split(/\r?\n/)
    .filter((l) => l.trim() !== "")
    .map((line) => {
      // Quote-aware split so a title like "Part 1, intro" stays one cell.
      const cells: string[] = [];
      let cur = "";
      let quoted = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"' && quoted && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') quoted = !quoted;
        else if (ch === "," && !quoted) { cells.push(cur.trim()); cur = ""; }
        else cur += ch;
      }
      cells.push(cur.trim());
      return cells;
    });
  if (rows[0]?.[0]?.toLowerCase() === "drive_link") rows.shift();
  return rows;
}

export default function RandomiserPanel({ campaignId, enabled }: { campaignId: string; enabled: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(enabled);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [countsError, setCountsError] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const [switchMsg, setSwitchMsg] = useState<Message | null>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [csvText, setCsvText] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<Message | null>(null);
  const [result, setResult] = useState<ReelUploadResult | null>(null);
  const [inputKey, setInputKey] = useState(0);

  const loadCounts = useCallback(async () => {
    try {
      setCounts(await call(getReelCounts(campaignId)));
      setCountsError(null);
    } catch (e) {
      setCountsError(e instanceof Error ? e.message : "Could not load reel counts.");
    }
  }, [campaignId]);

  useEffect(() => { loadCounts(); }, [loadCounts]);

  const hasReels = (counts?.total ?? 0) > 0;
  const rows = csvText ? previewRows(csvText) : [];

  async function toggle(next: boolean) {
    const held = counts?.held;
    const heldText = held == null ? "Any reels clippers are holding" : held === 1 ? "The 1 reel clippers are holding" : `The ${held} reels clippers are holding`;
    if (!next && !window.confirm(
      `Turn off the randomiser? ${heldText} will be released, and clippers go back to posting their own clips. Clips already submitted stay as they are, and your reel list is kept.`,
    )) return;
    setSwitching(true);
    setSwitchMsg(null);
    try {
      await call(setRandomiser(campaignId, next));
      setOn(next);
      setSwitchMsg({
        tone: "ok",
        text: next
          ? "Randomiser is on. Each clipper now gets one random reel to post."
          : "Randomiser is off. Clippers post their own clips again.",
      });
      router.refresh();
      loadCounts();
    } catch (e) {
      setSwitchMsg({ tone: "err", text: e instanceof Error ? e.message : "Could not change the randomiser." });
    } finally {
      setSwitching(false);
    }
  }

  async function pickFile(file: File | undefined) {
    setUploadMsg(null);
    setResult(null);
    setCsvText(null);
    setFileName(null);
    if (!file) return;
    if (file.size > MAX_CSV_BYTES) {
      return setUploadMsg({ tone: "err", text: "That file is over 1 MB. Split it into smaller CSV files and upload them one by one." });
    }
    try {
      const text = await file.text();
      if (previewRows(text).length === 0) {
        return setUploadMsg({ tone: "err", text: "That file has no reel rows. Put one Drive link per line." });
      }
      setFileName(file.name);
      setCsvText(text);
    } catch {
      setUploadMsg({ tone: "err", text: "Could not read that file. Save it as CSV and try again." });
    }
  }

  function clearFile() {
    setCsvText(null);
    setFileName(null);
    setInputKey((k) => k + 1);
  }

  async function upload() {
    if (!csvText) return;
    setUploading(true);
    setUploadMsg(null);
    setResult(null);
    try {
      const r = await call(uploadReels(campaignId, csvText));
      setResult(r);
      clearFile();
      loadCounts();
    } catch (e) {
      setUploadMsg({ tone: "err", text: e instanceof Error ? e.message : "Upload failed. Please try again." });
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-4 p-6">
        <div>
          <h2 className="text-base font-semibold text-ink">Randomiser</h2>
          <p className="mt-1 text-sm text-ink-soft">
            Upload finished videos as Google Drive links. Each clipper is handed one random reel at a time to post on their own account, and no two clippers get the same reel until every reel has been used.
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-4 sm:max-w-sm">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-ink-faint">Reels</dt>
            <dd className="mt-1 text-2xl font-semibold text-ink">{counts ? counts.total : "–"}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-ink-faint">Held by clippers now</dt>
            <dd className="mt-1 text-2xl font-semibold text-ink">{counts ? counts.held : "–"}</dd>
          </div>
        </dl>
        {countsError && <p role="alert" className="text-sm text-status-error">{countsError}</p>}

        <label className={`flex items-start gap-3 text-sm font-semibold text-ink ${hasReels || on ? "" : "opacity-60"}`}>
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-current"
            checked={on}
            onChange={(e) => toggle(e.target.checked)}
            // Turning off is always allowed; turning on needs a reel.
            disabled={switching || (!on && !hasReels)}
            aria-describedby="randomiser-switch-note"
          />
          <span>
            {switching ? "Saving…" : "Use the randomiser for this campaign"}
            <span id="randomiser-switch-note" className="mt-0.5 block text-xs font-normal text-ink-faint">
              {on
                ? "On: clippers get a reel from your list and submit the Instagram or YouTube link where they posted it. Turning it off releases reels clippers are holding."
                : hasReels
                  ? "Off: clippers post their own clips as usual."
                  : "Upload at least one reel below to turn this on."}
            </span>
          </span>
        </label>
        <div aria-live="polite">
          {switchMsg && (
            <p className={`text-sm ${switchMsg.tone === "ok" ? "text-status-success" : "text-status-error"}`}>{switchMsg.text}</p>
          )}
        </div>
      </Card>

      <Card className="space-y-4 p-6">
        <div>
          <h3 className="text-sm font-semibold text-ink">Add reels from a CSV</h3>
          <p className="mt-1 text-xs text-ink-faint">
            One reel per row. Columns: <code>drive_link</code> (required) and <code>title</code> (optional). A header row is optional. Uploads only add reels: links already on the list are skipped, and nothing is ever removed. Make sure each Drive file is shared as &ldquo;Anyone with the link&rdquo;.
          </p>
          <a
            href={EXAMPLE_HREF}
            download="reels-example.csv"
            className="mt-2 inline-flex min-h-[44px] items-center text-sm font-medium text-ink underline decoration-ink/30 underline-offset-2 hover:decoration-ink"
          >
            Download example CSV
          </a>
        </div>

        <div>
          <label htmlFor="reel-csv" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-faint">
            CSV file (max 1 MB)
          </label>
          <input
            key={inputKey}
            id="reel-csv"
            type="file"
            accept=".csv,text/csv"
            disabled={uploading}
            onChange={(e) => pickFile(e.target.files?.[0])}
            className="block w-full text-sm text-ink-soft file:mr-3 file:rounded-full file:border-0 file:bg-ink/5 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-ink"
          />
        </div>

        {csvText && (
          <div className="space-y-3">
            <p className="text-sm text-ink-soft">
              <span className="font-semibold text-ink">{fileName}</span>: {rows.length} row{rows.length === 1 ? "" : "s"}
              {rows.length > PREVIEW_ROWS ? `, showing the first ${PREVIEW_ROWS}` : ""}.
            </p>
            <div className="overflow-x-auto rounded-lg border border-line/10">
              <table className="w-full text-sm">
                <caption className="sr-only">Preview of the first rows in your CSV</caption>
                <thead>
                  <tr className="border-b border-line/10 text-left text-xs font-semibold uppercase tracking-wider text-ink-faint">
                    <th className="px-3 py-2">Drive link</th>
                    <th className="px-3 py-2">Title</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/10">
                  {rows.slice(0, PREVIEW_ROWS).map((r, i) => (
                    <tr key={i}>
                      <td className="max-w-[320px] truncate px-3 py-2 text-ink-soft">{r[0] || <em>missing</em>}</td>
                      <td className="px-3 py-2 text-ink-soft">{r[1] || <span className="text-ink-faint">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={upload} disabled={uploading}>
                {uploading ? "Uploading…" : `Add ${rows.length} reel${rows.length === 1 ? "" : "s"}`}
              </Button>
              <Button variant="quiet" onClick={clearFile} disabled={uploading}>Cancel</Button>
            </div>
          </div>
        )}

        <div aria-live="polite" className="space-y-2">
          {uploadMsg && (
            <p className={`text-sm ${uploadMsg.tone === "ok" ? "text-status-success" : "text-status-error"}`}>{uploadMsg.text}</p>
          )}
          {result && (
            <>
              <p className="text-sm text-status-success">
                Added {result.added} reel{result.added === 1 ? "" : "s"}, skipped {result.skipped} duplicate{result.skipped === 1 ? "" : "s"}.
              </p>
              {result.errors.length > 0 && (
                <div className="text-sm text-status-error">
                  <p>{result.errors.length} row{result.errors.length === 1 ? "" : "s"} could not be added:</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5">
                    {result.errors.map((err, i) => <li key={i}>{err}</li>)}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
