"use client";
import { Check, Upload, X } from "lucide-react";
import { MIN_PAYOUT_USD } from "@/lib/payout-math";
import { PLATFORM_LABELS, type Campaign } from "@/lib/types";

/** "Post on TikTok or X from a verified account, with #tag." Built from the campaign's own rules. */
function postStep(c: Campaign): string {
  const platforms = c.platforms.map((p) => PLATFORM_LABELS[p] ?? p);
  const where = platforms.length > 1 ? `${platforms.slice(0, -1).join(", ")} or ${platforms[platforms.length - 1]}` : platforms[0];
  const tags = [...(c.requiredHashtags ?? []), ...(c.requiredTags ?? [])];
  return `Post ${where ? `on ${where} ` : ""}from an account you've verified${tags.length ? `, and include ${tags.join(" ")}` : ""}.`;
}

/**
 * Shown right after joining: confirms it worked, then teaches the three
 * things that decide whether a first clip gets paid, ending on the action.
 * role="status" so screen readers announce the success too.
 */
export default function JoinedWelcome({
  campaign,
  onUpload,
  onDismiss,
}: {
  campaign: Campaign;
  onUpload: () => void;
  onDismiss: () => void;
}) {
  const steps = [
    { title: "Read the brief", body: "The rules and source files are below. Clips that miss them don't get paid." },
    { title: "Post your clip", body: postStep(campaign) },
    {
      title: "Upload the link here",
      body: `Views are counted automatically from then on. Cash out once you've earned $${MIN_PAYOUT_USD}.`,
    },
  ];
  return (
    <section role="status" aria-labelledby="joined-title" className="relative rounded-card border border-status-success/30 bg-status-success/[0.06] p-5 sm:p-6">
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss"
        className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full text-ink-faint transition-colors hover:bg-ink/5 hover:text-ink"
      >
        <X size={16} aria-hidden />
      </button>
      <p className="flex items-center gap-2 text-sm font-semibold text-status-success">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-status-success text-white" aria-hidden>
          <Check size={14} />
        </span>
        Campaign joined
      </p>
      <h2 id="joined-title" className="display mt-2 pr-10 text-xl text-ink sm:text-2xl">
        You&apos;re in. Here&apos;s how to earn on {campaign.name}.
      </h2>
      <ol className="mt-5 grid gap-4 sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title} className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line/15 text-xs font-bold text-ink" aria-hidden>
              {i + 1}
            </span>
            <div>
              <h3 className="text-sm font-bold text-ink">{s.title}</h3>
              <p className="mt-0.5 text-sm leading-relaxed text-ink-soft">{s.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <button type="button" onClick={onUpload} className="glass-btn-primary mt-6 inline-flex min-h-[48px] items-center gap-2 px-6 text-sm">
        <Upload size={15} aria-hidden /> Upload your first clip
      </button>
    </section>
  );
}
