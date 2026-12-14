/**
 * Support requests: shared constants and types (plain module: server + client).
 * People see "Support"; the code and the platform_feedback table keep the name
 * they were built with, and the stored category and status values are fixed by
 * that table (migration 027), so only the labels changed.
 */

export type FeedbackCategory = "bug" | "feature" | "improvement" | "other";
export type FeedbackStatus = "new" | "planned" | "done" | "closed";

export const FEEDBACK_CATEGORIES: { value: FeedbackCategory; label: string; hint: string }[] = [
  { value: "other", label: "Get help", hint: "Payments, clips, campaigns or your account" },
  { value: "bug", label: "Report a problem", hint: "Something is broken or behaves wrongly" },
  { value: "feature", label: "Suggest a feature", hint: "Something new you'd like Wondeed to do" },
  { value: "improvement", label: "Suggest an improvement", hint: "Make an existing part better or easier" },
];

/** Ideas get planned and shipped; everything else gets worked on and resolved. */
const isIdea = (category: FeedbackCategory) => category === "feature" || category === "improvement";

export function statusLabel(status: FeedbackStatus, category: FeedbackCategory): string {
  if (status === "new") return "Received";
  if (status === "closed") return "Closed";
  if (status === "planned") return isIdea(category) ? "Planned" : "In progress";
  return isIdea(category) ? "Shipped" : "Resolved";
}

const MAX_REPLY = 1000;

/**
 * What an admin's move or reply changes, and the title of the notification it
 * sends (null: nobody is told). Moving on without a new reply keeps the last
 * one. Every reply is announced, and every move except a reopen.
 */
export function planUpdate(
  current: { status: FeedbackStatus; category: FeedbackCategory },
  status: FeedbackStatus,
  note?: string
): { patch: { status: FeedbackStatus; admin_note?: string }; notice: string | null } {
  const reply = note?.trim().slice(0, MAX_REPLY);
  const patch = reply ? { status, admin_note: reply } : { status };
  if (status === current.status || status === "new") {
    return { patch, notice: reply ? "Support replied to you" : null };
  }
  const idea = isIdea(current.category);
  const notices = {
    planned: idea ? "Your idea is planned" : "We're working on your support request",
    done: idea ? "Your idea shipped" : "Your support request is resolved",
    closed: idea ? "Your idea was closed" : "Your support request is closed",
  };
  return { patch, notice: notices[status] };
}

/** Max submissions per user per rolling 24h. */
export const FEEDBACK_DAILY_LIMIT = 10;

export interface FeedbackItem {
  id: string;
  category: FeedbackCategory;
  message: string;
  rating: number | null;
  status: FeedbackStatus;
  adminNote: string | null;
  createdAt: string;
}

export interface AdminFeedbackItem extends FeedbackItem {
  userId: string | null;
  userName: string;
  userEmail: string;
  role: string;
  page: string | null;
}
