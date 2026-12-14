"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bug, Lightbulb, LifeBuoy, Send, Sparkles, Star } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { submitFeedback } from "@/lib/feedback-actions";
import { call } from "@/lib/action-result";
import {
  FEEDBACK_CATEGORIES,
  statusLabel,
  type FeedbackCategory,
  type FeedbackItem,
} from "@/lib/feedback";

const ICONS: Record<FeedbackCategory, typeof Bug> = {
  feature: Lightbulb,
  improvement: Sparkles,
  bug: Bug,
  other: LifeBuoy,
};

const STATUS_TONE = { new: "default", planned: "warning", done: "success", closed: "default" } as const;

/** Support form + the user's own requests with their status and our replies. */
export default function FeedbackPanel({ initial, audience }: { initial: FeedbackItem[] | null; audience: "clipper" | "brand" }) {
  const [category, setCategory] = useState<FeedbackCategory>("other");
  const [message, setMessage] = useState("");
  const [rating, setRating] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const router = useRouter();
  // A star rating fits an idea, not someone asking for help.
  const isIdea = category === "feature" || category === "improvement";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (message.trim().length < 5) {
      setError("Tell us a little more (at least 5 characters).");
      return;
    }
    setSaving(true);
    setError(null);
    setSent(false);
    try {
      await call(submitFeedback({ category, message, rating: isIdea ? rating : null, page: document.referrer ? new URL(document.referrer).pathname : null }));
      setSent(true);
      setMessage("");
      setRating(null);
      router.refresh();
    } catch (err: any) {
      setError(err.message ?? "Could not send your message.");
    } finally {
      setSaving(false);
    }
  }

  const placeholder: Record<FeedbackCategory, string> = {
    other:
      audience === "brand"
        ? "What do you need help with? Add the campaign name if it's about one."
        : "What do you need help with? Add the clip link or campaign name if it's about one.",
    bug: "What happened, and what did you expect? Which page were you on?",
    feature:
      audience === "brand"
        ? "e.g. Let me export clip performance per creator as a CSV"
        : "e.g. Show me which of my clips is closest to the next payout",
    improvement: "What should we change, and why would it help you?",
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-5">
      <Card className="p-6 lg:col-span-3">
        <h2 className="font-bold text-ink">Contact support</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Our team reads every message. You&apos;ll get a notification when we reply.
        </p>
        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          <fieldset>
            <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-faint">What is it about?</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {FEEDBACK_CATEGORIES.map((c) => {
                const Icon = ICONS[c.value];
                const active = category === c.value;
                return (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setCategory(c.value)}
                    aria-pressed={active}
                    className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                      active ? "border-ink/50 bg-ink/[0.05]" : "border-line/15 hover:border-ink/30"
                    }`}
                  >
                    <Icon size={18} className="mt-0.5 shrink-0 text-ink" aria-hidden />
                    <span>
                      <span className="block text-sm font-semibold text-ink">{c.label}</span>
                      <span className="block text-xs text-ink-faint">{c.hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <label className="block">
            <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-ink-faint">Your message</span>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={6}
              maxLength={4000}
              placeholder={placeholder[category]}
              className="w-full rounded-lg border border-line/15 bg-paper px-3 py-2.5 text-base text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-ink/40 sm:text-sm"
            />
            <span className="mt-1 block text-right text-xs text-ink-faint tnum">{message.length}/4000</span>
          </label>

          {isIdea && (
            <div>
              <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-ink-faint">
                How is Wondeed working for you? <span className="normal-case tracking-normal">(optional)</span>
              </span>
              <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={rating === n}
                    aria-label={`${n} star${n === 1 ? "" : "s"}`}
                    onClick={() => setRating(rating === n ? null : n)}
                    className="flex h-10 w-10 items-center justify-center rounded-md transition-colors hover:bg-ink/5"
                  >
                    <Star size={20} className={rating != null && n <= rating ? "fill-ink text-ink" : "text-ink-faint"} aria-hidden />
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && <p role="alert" className="rounded-md bg-status-error/10 px-4 py-2.5 text-sm text-status-error">{error}</p>}
          {sent && (
            <p role="status" className="rounded-md bg-status-success/10 px-4 py-2.5 text-sm text-status-success">
              Message sent. You&apos;ll get a notification when we reply.
            </p>
          )}

          <Button type="submit" disabled={saving}>
            <Send size={15} /> {saving ? "Sending…" : "Send message"}
          </Button>
        </form>
      </Card>

      <section className="space-y-3 lg:col-span-2">
        <h2 className="font-bold text-ink">Your requests</h2>
        {initial === null ? (
          <p className="text-sm text-ink-soft">We couldn&apos;t load your requests. Refresh the page to try again.</p>
        ) : initial.length === 0 ? (
          <EmptyState title="Nothing sent yet" body="Your messages show up here, with their status and our replies." />
        ) : (
          initial.map((f) => {
            const cat = FEEDBACK_CATEGORIES.find((c) => c.value === f.category);
            return (
              <Card key={f.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink-faint">
                    {cat?.label ?? "Support"} · {f.createdAt}
                  </span>
                  <Badge tone={STATUS_TONE[f.status]}>{statusLabel(f.status, f.category)}</Badge>
                </div>
                <p className="mt-2 line-clamp-4 whitespace-pre-wrap break-words text-sm text-ink">{f.message}</p>
                {f.adminNote && (
                  <p className="mt-2 rounded-md bg-ink/[0.04] px-3 py-2 text-sm text-ink-soft">
                    <span className="font-semibold text-ink">Support: </span>
                    {f.adminNote}
                  </p>
                )}
              </Card>
            );
          })
        )}
      </section>
    </div>
  );
}
