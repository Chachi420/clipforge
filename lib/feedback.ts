/** Shared feedback constants and types (plain module: server + client). */

export type FeedbackCategory = "bug" | "feature" | "improvement" | "other";
export type FeedbackStatus = "new" | "planned" | "done" | "closed";

export const FEEDBACK_CATEGORIES: { value: FeedbackCategory; label: string; hint: string }[] = [
  { value: "feature", label: "Feature request", hint: "Something new you'd like Wondeed to do" },
  { value: "improvement", label: "Improvement", hint: "Make an existing part better or easier" },
  { value: "bug", label: "Bug", hint: "Something is broken or behaves wrongly" },
  { value: "other", label: "Other", hint: "Anything else on your mind" },
];

export const FEEDBACK_STATUS_LABELS: Record<FeedbackStatus, string> = {
  new: "Received",
  planned: "Planned",
  done: "Shipped",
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
