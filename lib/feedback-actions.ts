"use server";

// Support requests from clippers and brands (Dashboard/Brand → Support).
// Stored in platform_feedback (migration 027). Users write and read their
// own rows through RLS; admin triage lives in admin-actions.ts.

import { attempt } from "./action-result";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { adminDb } from "./admin-db";
import { insertNotificationInternal } from "./admin-internal";
import { ADMIN_EMAIL } from "./admin";
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_DAILY_LIMIT,
  type FeedbackCategory,
  type FeedbackItem,
} from "./feedback";

function missingTable(message: string) {
  return /platform_feedback/.test(message) && /does not exist|schema cache|could not find/i.test(message);
}

async function sessionUser() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new Error("Demo mode: connect Supabase to contact support.");
  }
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, userId: user.id };
}

async function submitFeedback__impl(input: {
  category: FeedbackCategory;
  message: string;
  rating?: number | null;
  page?: string | null;
}) {
  const { supabase, userId } = await sessionUser();
  const category = FEEDBACK_CATEGORIES.some((c) => c.value === input.category) ? input.category : "other";
  const message = (input.message ?? "").trim();
  if (message.length < 5) throw new Error("Tell us a little more (at least 5 characters).");
  if (message.length > 4000) throw new Error("Please keep your message under 4,000 characters.");
  const rating =
    input.rating == null ? null : Math.max(1, Math.min(5, Math.round(Number(input.rating)))) || null;
  const page = (input.page ?? "").trim().slice(0, 200) || null;

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error: countError } = await supabase
    .from("platform_feedback")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", since);
  if (countError) {
    if (missingTable(countError.message)) throw new Error("Support isn't switched on yet. Email support@wondeed.com instead.");
    throw new Error(countError.message);
  }
  if ((count ?? 0) >= FEEDBACK_DAILY_LIMIT) {
    throw new Error(`You've sent ${FEEDBACK_DAILY_LIMIT} messages today. For anything urgent, email support@wondeed.com.`);
  }

  const { data: profile } = await supabase.from("profiles").select("role, display_name").eq("id", userId).maybeSingle();
  const role = (profile as any)?.role === "brand" ? "brand" : "clipper";

  const { error } = await supabase
    .from("platform_feedback")
    .insert({ user_id: userId, role, category, message, rating, page });
  if (error) throw new Error(error.message);

  // Let the admin know (best-effort: the row is already saved).
  try {
    const db = adminDb();
    const { data: admin } = await db.from("profiles").select("id").eq("email", ADMIN_EMAIL).maybeSingle();
    const adminId = (admin as any)?.id;
    if (adminId) {
      const label = FEEDBACK_CATEGORIES.find((c) => c.value === category)?.label ?? "Support";
      await insertNotificationInternal(
        adminId,
        "feedback_received",
        `New support request (${label}) from ${(profile as any)?.display_name ?? `a ${role}`}`,
        message.length > 180 ? `${message.slice(0, 177)}…` : message
      );
    }
  } catch {
    /* notification is optional */
  }

  revalidatePath("/dashboard/support");
  revalidatePath("/brand/support");
  revalidatePath("/admin/support");
}

/** The signed-in user's own requests, newest first; null when the read
 *  failed. Empty in demo mode — the page still renders the form. */
export async function getMyFeedback(): Promise<FeedbackItem[] | null> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return [];
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from("platform_feedback")
    .select("id, category, message, rating, status, admin_note, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) {
    console.error("[support] own requests failed:", user.id, error.message);
    return null;
  }
  return ((data ?? []) as any[]).map((r) => ({
    id: r.id,
    category: r.category,
    message: r.message,
    rating: r.rating ?? null,
    status: r.status,
    adminNote: r.admin_note ?? null,
    createdAt: (r.created_at ?? "").slice(0, 10),
  }));
}

// ── Client-facing wrappers ──────────────────────────────────
// Failures come back as data (see lib/action-result.ts). Callers: `await call(action(...))`.

export async function submitFeedback(...args: Parameters<typeof submitFeedback__impl>) {
  return attempt(() => submitFeedback__impl(...args));
}
