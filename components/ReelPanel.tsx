"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink } from "lucide-react";
import CopyButton from "@/components/CopyButton";
import { Button, Card, Field, Skeleton, inputCls } from "@/components/ui";
import { call } from "@/lib/action-result";
import { uploadClips } from "@/lib/actions";
import { detectPlatform } from "@/lib/clip-platform";
import { reviewPromise } from "@/lib/clip-status";
import { getMyReel, getReel } from "@/lib/reel-actions";
import type { HeldReel } from "@/lib/reel-types";
import { safeHref } from "@/lib/safe-url";

type View =
  | { kind: "loading" }
  | { kind: "idle" } // holds nothing: Get a reel
  | { kind: "holding"; reel: HeldReel }
  | { kind: "done"; heldForReview: number } // just submitted: Get next reel
  | { kind: "none"; why: "posted_all" | "all_taken" } // getReel found nothing for them
  | { kind: "failed"; message: string }; // couldn't load the held reel

/** A thrown error's message, or the fallback for anything else. */
const messageOf = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback;

const ERROR_CLS = "rounded-card border border-status-error/25 bg-status-error/10 px-3 py-2 text-sm text-status-error";

/** The two boxes must hold the platform they name; the server checks again. */
function checkLinks(instagram: string, youtube: string): string | null {
  if (!instagram && !youtube) return "Paste the link of your Instagram post, your YouTube post, or both.";
  if (instagram && detectPlatform(instagram) !== "instagram") return "The Instagram box needs an instagram.com link.";
  if (youtube && detectPlatform(youtube) !== "youtube") return "The YouTube box needs a youtube.com or youtu.be link.";
  return null;
}

/**
 * Randomiser campaigns (#175): the clipper's one held reel and its submit form.
 * Replaces Upload clips on the campaign page. One reel at a time, no skip:
 * submitting releases it and Get next reel claims another.
 */
export default function ReelPanel({ campaignId }: { campaignId: string }) {
  const router = useRouter();
  const [view, setView] = useState<View>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [instagram, setInstagram] = useState("");
  const [youtube, setYoutube] = useState("");

  async function load() {
    setView({ kind: "loading" });
    try {
      const reel = await call(getMyReel(campaignId));
      setView(reel ? { kind: "holding", reel } : { kind: "idle" });
    } catch (e) {
      setView({ kind: "failed", message: messageOf(e, "We couldn’t load your reel.") });
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId]);

  async function claim() {
    setBusy(true);
    setError(null);
    try {
      const result = await call(getReel(campaignId));
      setInstagram("");
      setYoutube("");
      setView(result.reel ? { kind: "holding", reel: result.reel } : { kind: "none", why: result.why });
    } catch (e) {
      setError(messageOf(e, "Couldn’t get a reel. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const ig = instagram.trim();
    const yt = youtube.trim();
    const invalid = checkLinks(ig, yt);
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(null);
    try {
      const { heldForReview } = await call(uploadClips(campaignId, [ig, yt].filter(Boolean)));
      setView({ kind: "done", heldForReview });
      router.refresh(); // Your clips below picks up the new rows.
    } catch (err) {
      setError(messageOf(err, "Couldn’t submit. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  const errorBox = error && (
    <p role="alert" className={`mt-3 ${ERROR_CLS}`}>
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
  );

  return (
    <Card className="p-5 sm:p-6">
      <section id="reel" aria-labelledby="reel-heading" aria-busy={view.kind === "loading" || busy}>
        <h2 id="reel-heading" className="display text-xl">
          Your reel
        </h2>
        <div aria-live="polite">
          {view.kind === "loading" && <Skeleton lines={3} className="mt-4" />}

          {view.kind === "failed" && (
            <>
              <p role="alert" className={`mt-3 ${ERROR_CLS}`}>
                {view.message} Refresh the page or try again.
              </p>
              <Button variant="outline" className="mt-4" onClick={load}>
                Try again
              </Button>
            </>
          )}

          {view.kind === "idle" && (
            <>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                This campaign gives you a finished video to post. Get a reel, post it on your page, then paste the link
                here. You hold one reel at a time.
              </p>
              <Button className="mt-4" onClick={claim} disabled={busy}>
                {busy ? "Getting your reel…" : "Get a reel"}
              </Button>
            </>
          )}

          {view.kind === "none" && (
            <>
              {view.why === "posted_all" ? (
                <>
                  <p className="mt-3 font-semibold text-ink">You’ve posted every reel for now</p>
                  <p className="mt-1 text-sm leading-relaxed text-ink-soft">
                    There’s no new reel for you right now. The brand adds more over time, so check back later.
                  </p>
                </>
              ) : (
                <>
                  <p className="mt-3 font-semibold text-ink">All reels are taken right now</p>
                  <p className="mt-1 text-sm leading-relaxed text-ink-soft">
                    Other clippers are working on every reel you haven’t posted. One frees up as soon as someone
                    submits, so check again in a little while.
                  </p>
                </>
              )}
              <Button variant="outline" className="mt-4" onClick={claim} disabled={busy}>
                {busy ? "Checking…" : "Check again"}
              </Button>
            </>
          )}

          {view.kind === "done" && (
            <>
              <div className="mt-3 rounded-card border border-status-success/25 bg-status-success/10 p-4 text-sm">
                <p className="font-semibold text-status-success">Submitted. Your reel is done.</p>
                {view.heldForReview > 0 && <p className="mt-1 text-ink-soft">{reviewPromise(view.heldForReview)}</p>}
              </div>
              <Button className="mt-4" onClick={claim} disabled={busy}>
                {busy ? "Getting your reel…" : "Get next reel"}
              </Button>
            </>
          )}

          {view.kind === "holding" && (
            <HeldReelSteps
              reel={view.reel}
              instagram={instagram}
              youtube={youtube}
              setInstagram={setInstagram}
              setYoutube={setYoutube}
              busy={busy}
              onSubmit={submit}
            />
          )}
        </div>
        {errorBox}
      </section>
    </Card>
  );
}

function HeldReelSteps({
  reel, instagram, youtube, setInstagram, setYoutube, busy, onSubmit,
}: {
  reel: HeldReel;
  instagram: string;
  youtube: string;
  setInstagram: (v: string) => void;
  setYoutube: (v: string) => void;
  busy: boolean;
  onSubmit: (e: React.FormEvent) => void;
}) {
  const href = safeHref(reel.driveUrl);
  const count = [instagram, youtube].filter((v) => v.trim()).length;
  return (
    <>
      {reel.title && <p className="mt-2 font-semibold text-ink">{reel.title}</p>}
      <p className="mt-1 text-sm text-ink-soft">This reel stays yours until you submit it. Then you can get the next one.</p>
      <ol className="mt-4 list-decimal space-y-3 pl-5 text-sm leading-relaxed text-ink-soft">
        <li>
          Download the video from Google Drive.
          <span className="mt-2 flex flex-wrap gap-2">
            {href ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="glass-btn inline-flex min-h-[44px] items-center gap-2 px-4 text-sm font-semibold text-ink lg:min-h-[32px]"
              >
                <ExternalLink size={14} aria-hidden /> Open in Google Drive
              </a>
            ) : (
              <span className="text-status-error">This reel’s link is broken. Contact support.</span>
            )}
            {href && <CopyButton text={href} label="Copy Drive link" />}
          </span>
        </li>
        <li>Post it unchanged on your own Instagram or YouTube page. Posting on both is fine.</li>
        <li>Paste the post link below within 24 hours of posting. We review it within 24 hours.</li>
      </ol>
      <form onSubmit={onSubmit} className="mt-5 space-y-3" noValidate>
        <Field label="Instagram post link">
          <input
            type="url"
            inputMode="url"
            value={instagram}
            onChange={(e) => setInstagram(e.target.value.slice(0, 500))}
            placeholder="https://www.instagram.com/reel/…"
            className={inputCls}
          />
        </Field>
        <Field label="YouTube post link">
          <input
            type="url"
            inputMode="url"
            value={youtube}
            onChange={(e) => setYoutube(e.target.value.slice(0, 500))}
            placeholder="https://youtube.com/shorts/…"
            className={inputCls}
          />
        </Field>
        <p className="text-xs text-ink-faint">Fill in one or both. Checking a post can take up to a minute.</p>
        <Button type="submit" disabled={busy || count === 0}>
          {busy ? "Submitting…" : count === 2 ? "Submit both posts" : "Submit post"}
        </Button>
      </form>
    </>
  );
}
