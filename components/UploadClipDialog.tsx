"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Dialog, inputCls } from "./ui";
import { uploadClips } from "@/lib/actions";
import { call } from "@/lib/action-result";
import { reviewPromise } from "@/lib/clip-status";

export default function UploadClipDialog({
  campaignId, campaignName, onClose,
}: {
  campaignId: string; campaignName: string; onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ inserted: number; heldForReview: number } | null>(null);
  const router = useRouter();
  const urls = text.split("\n").map((l) => l.trim()).filter(Boolean);

  async function submit() {
    setSaving(true);
    setError(null);
    try {
      const { inserted, heldForReview } = await call(uploadClips(campaignId, urls));
      setDone({ inserted, heldForReview });
    } catch (e: any) {
      setError(e.message ?? "Upload failed.");
    } finally {
      setSaving(false);
    }
  }

  function finish() {
    onClose();
    router.refresh();
  }

  if (done) {
    return (
      <Dialog title="Upload clips" subtitle={campaignName} onClose={finish}>
        <div className="rounded-card border border-status-success/25 bg-status-success/10 p-4 text-sm">
          <p className="font-semibold text-status-success">
            {done.inserted} link{done.inserted === 1 ? "" : "s"} submitted.
          </p>
          {done.heldForReview > 0 && (
            <p className="mt-1 text-ink-soft">{reviewPromise(done.heldForReview)}</p>
          )}
        </div>
        <div className="mt-5 flex justify-end">
          <Button onClick={finish}>Done</Button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title="Upload clips" subtitle={campaignName} onClose={onClose}>
      <textarea
        rows={6}
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, 5000))}
        placeholder={"Paste clip URLs here (one per line, up to 25)..."}
        aria-label="Clip URLs, one per line"
        className={inputCls}
      />
      <p className="mt-2 text-xs text-ink-faint">Supports Instagram, YouTube and TikTok. We read the page name from each link, so there&apos;s no account to set up first. You can also post with /submit in the Wondeed Discord.</p>
      {error && (
        <p role="alert" className="mt-3 rounded-card border border-status-error/25 bg-status-error/10 px-3 py-2 text-sm text-status-error">
          {error}
          {/discord/i.test(error) && (
            <>
              {" "}
              <a href="/dashboard/settings#discord" className="font-semibold underline">
                Open Discord settings →
              </a>
            </>
          )}
        </p>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button disabled={urls.length === 0 || saving} onClick={submit}>
          {saving ? "Uploading…" : `Upload ${urls.length} clip${urls.length === 1 ? "" : "s"}`}
        </Button>
      </div>
    </Dialog>
  );
}
