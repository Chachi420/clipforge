"use server";

import { getSessionUser } from "./auth";
import { recordFlow } from "./flow-log";

/** Record a page crash seen by a signed-in user. Signed-out visitors are not
 *  recorded: this is callable by anyone, and their server errors are already
 *  in the Vercel log. */
export async function reportPageError(message: string, path: string, digest?: string): Promise<void> {
  const user = await getSessionUser();
  if (!user) return;
  const text = String(message || "Unknown error").slice(0, 300);
  const where = String(path).split("?")[0].slice(0, 120);
  // The digest finds the full stack trace in the Vercel log.
  recordFlow({ flow: "page_error", error: text, detail: digest ? `${where} #${String(digest).slice(0, 40)}` : where, userId: user.id });
}
