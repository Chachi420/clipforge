/**
 * Internal admin helpers — NOT server actions.
 * Import only from server-side code (admin actions with requireAdmin,
 * or the HMAC-signed email-action route). Never import from client components.
 */
import { adminDb } from "./admin-db";
import { notifyDiscordUser } from "./discord/notify";

/** False when the notification couldn't be saved; the failure is logged. */
export async function insertNotificationInternal(
  userId: string,
  type: string,
  title: string,
  body: string
): Promise<boolean> {
  const db = adminDb();
  const { error } = await db.from("notifications").insert({ user_id: userId, type, title, body });
  if (error) console.error("[notifications] insert failed:", type, error.message);
  // Mirror to the user's Discord DMs (background, best-effort).
  notifyDiscordUser(userId, type, title, body);
  return !error;
}

export async function logAdminActionInternal(input: {
  actor: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  metadata?: Record<string, unknown>;
}) {
  const db = adminDb();
  const { error } = await db.from("admin_audit_log").insert({
    actor: input.actor,
    action: input.action,
    target_type: input.targetType,
    target_id: input.targetId,
    summary: input.summary,
    metadata: input.metadata ?? {},
  });
  if (error) console.error("[audit] insert failed:", input.action, error.message);
}
