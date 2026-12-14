"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { updateFeedback } from "@/lib/admin-actions";
import { call } from "@/lib/action-result";
import {
  FEEDBACK_CATEGORIES,
  statusLabel,
  type AdminFeedbackItem,
  type FeedbackCategory,
  type FeedbackStatus,
} from "@/lib/feedback";

const STATUS_TONE = { new: "default", planned: "warning", done: "success", closed: "default" } as const;
const STATUSES: FeedbackStatus[] = ["planned", "done", "closed", "new"];

/** What the button that moves a request there says. */
function moveLabel(status: FeedbackStatus, category: FeedbackCategory): string {
  if (status === "new") return "Reopen";
  if (status === "closed") return "Close";
  return statusLabel(status, category);
}

export default function FeedbackTriage({ items }: { items: AdminFeedbackItem[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const router = useRouter();

  async function move(id: string, status: FeedbackStatus) {
    setBusy(id);
    setError(null);
    try {
      await call(updateFeedback(id, status, notes[id]));
      setNotes((n) => ({ ...n, [id]: "" }));
      router.refresh();
    } catch (e: any) {
      setError(e.message ?? "Update failed.");
    } finally {
      setBusy(null);
    }
  }

  if (items.length === 0) {
    return (
      <EmptyState
        title="No requests here"
        body="Messages from the clipper and brand Support pages show up here."
      />
    );
  }

  return (
    <div className="space-y-3">
      {error && <p className="rounded-md bg-status-error/10 px-4 py-2.5 text-sm text-status-error">{error}</p>}
      {items.map((f) => (
        <Card key={f.id} className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge>{FEEDBACK_CATEGORIES.find((c) => c.value === f.category)?.label ?? f.category}</Badge>
                <Badge tone={STATUS_TONE[f.status]}>{statusLabel(f.status, f.category)}</Badge>
                {f.status === "new" && f.adminNote && <Badge tone="success">Replied</Badge>}
                <span className="text-xs text-ink-faint">{f.createdAt}</span>
              </div>
              <p className="mt-1 text-sm text-ink-soft">
                <span className="font-medium text-ink">{f.userName}</span> · {f.role}
                {f.userEmail && <> · {f.userEmail}</>}
                {f.page && <> · from {f.page}</>}
              </p>
            </div>
            {f.rating != null && (
              <span className="flex items-center gap-0.5" aria-label={`${f.rating} of 5 stars`}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star key={n} size={14} className={n <= f.rating! ? "fill-ink text-ink" : "text-ink-faint"} aria-hidden />
                ))}
              </span>
            )}
          </div>
          <p className="mt-3 whitespace-pre-wrap break-words text-sm text-ink">{f.message}</p>
          {f.adminNote && (
            <p className="mt-2 rounded-md bg-ink/[0.04] px-3 py-2 text-sm text-ink-soft">
              <span className="font-semibold text-ink">Your last reply: </span>
              {f.adminNote}
            </p>
          )}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              value={notes[f.id] ?? ""}
              onChange={(e) => setNotes((n) => ({ ...n, [f.id]: e.target.value }))}
              aria-label={`Reply to ${f.userName}`}
              placeholder="Write a reply (they get a notification)"
              className="min-w-0 flex-1 rounded-lg border border-line/15 bg-paper px-3 py-2 text-sm text-ink outline-none placeholder:text-ink-faint focus:border-ink/40"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => move(f.id, f.status)}
                disabled={busy === f.id || !notes[f.id]?.trim()}
                variant="outline"
                className="!px-3 !py-1.5 text-xs"
              >
                Send reply
              </Button>
              {STATUSES.filter((s) => s !== f.status).map((s) => (
                <Button
                  key={s}
                  onClick={() => move(f.id, s)}
                  disabled={busy === f.id}
                  variant={s === "planned" || s === "done" ? "primary" : "outline"}
                  className="!px-3 !py-1.5 text-xs"
                >
                  {busy === f.id ? "…" : moveLabel(s, f.category)}
                </Button>
              ))}
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}
