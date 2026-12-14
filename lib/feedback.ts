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

export const FEEDBACK_STATUS_LABELS: Record<FeedbackStatus, string> = {
  new: "Received",
  planned: "In progress",
  done: "Resolved",
  closed: "Closed",
};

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
