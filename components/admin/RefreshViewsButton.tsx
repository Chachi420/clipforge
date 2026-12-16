"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { call } from "@/lib/action-result";
import { refreshAllViews } from "@/lib/admin-refresh-views";
import type { ScanResult } from "@/lib/view-scan";

export default function RefreshViewsButton() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function refresh() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await call(refreshAllViews()));
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The refresh failed.");
    } finally {
      setBusy(false);
    }
  }

  const updated = result ? result.youtubeUpdated + result.instagramUpdated + result.tiktokUpdated : 0;
  return (
    <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
      <div className="max-w-xl">
        <h2 className="text-base font-semibold text-ink">Clip views</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Views update by themselves once a day at 7:30 am IST. Refresh now to read every tracked clip&apos;s views
          straight away; everyone sees the new numbers. Instagram and TikTok use Apify credits and can take a few minutes.
        </p>
        {result && (
          <p role="status" className="mt-3 text-sm text-ink">
            Updated {updated} of {result.scanned} clips.
            {result.errors.length > 0 && <span className="mt-1 block text-status-error">{result.errors.join(" · ")}</span>}
          </p>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-status-error">{error}</p>}
      </div>
      <Button onClick={refresh} disabled={busy} className="inline-flex items-center gap-2">
        <RefreshCw size={16} aria-hidden className={busy ? "animate-spin motion-reduce:animate-none" : ""} />
        {busy ? "Refreshing…" : "Refresh views now"}
      </Button>
    </Card>
  );
}
