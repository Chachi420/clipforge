/**
 * Checks shared by every way an admin approves a clip (panel, bulk, email
 * link, Discord). Plain module so the paths can't drift apart.
 */
import { alreadyOwnedMessage, verifiedByAnotherUser } from "./account-ownership";
import { cleanHandle } from "./handle";
import type { Platform } from "./types";

type Db = { from: (table: string) => any };
export type ClipPage = { platform: string; account_handle: string | null; user_id: string };

/** Why this clip can't be approved yet, or null. Checked at approval as well
 *  as at upload: the page's owner may have verified it in between. */
export async function approvalBlock(db: Db, clip: ClipPage): Promise<string | null> {
  if (!clip.account_handle) {
    return "We couldn't read this clip's page. Add the page name in the admin Clips queue, then approve it.";
  }
  const taken = await verifiedByAnotherUser(db, clip.platform, clip.account_handle, clip.user_id);
  return taken ? alreadyOwnedMessage(clip.account_handle) : null;
}

/** Save the page name of a clip in review whose author couldn't be read. */
export async function fillPageName(db: Db, id: string, input: string): Promise<string> {
  const { data } = await db.from("clips").select("platform, user_id, account_handle, tracking_status").eq("id", id).single();
  const clip = data as (ClipPage & { tracking_status: string }) | null;
  if (!clip) throw new Error("Clip not found.");
  // A name read from the platform is never overwritten by hand.
  if (clip.account_handle || clip.tracking_status !== "pending_review") {
    throw new Error("Only a clip in review with no page name can be filled in.");
  }
  const handle = cleanHandle(clip.platform as Platform, input);
  const block = await approvalBlock(db, { ...clip, account_handle: handle });
  if (block) throw new Error(block);
  const { error } = await db.from("clips").update({ account_handle: handle }).eq("id", id).eq("tracking_status", "pending_review");
  if (error) throw new Error(error.message);
  return handle;
}

/** Why this payout can't be marked paid, or null. A clip flagged after the
 *  clipper asked to be paid is still priced into their request. */
export async function payoutBlock(db: Db, payoutId: string): Promise<string | null> {
  const { data, error } = await db
    .from("payout_items")
    .select("clip_id, clips!inner(tracking_status)")
    .eq("payout_id", payoutId)
    .eq("clips.tracking_status", "flagged");
  if (error) throw new Error("We couldn't check this payout for flagged clips. Please try again.");
  const count = (data ?? []).length;
  if (count === 0) return null;
  return `This request includes ${count} flagged clip${count === 1 ? "" : "s"}, so it wasn't marked paid. Reject the request (views on the other clips go back on the clipper's balance), or unflag first.`;
}
