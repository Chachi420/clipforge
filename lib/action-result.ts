/**
 * Server-action error transport.
 *
 * In production Next.js replaces the message of any error thrown from a
 * server action with a generic "An error occurred in the Server Components
 * render…" string, so a deliberate validation message ("brand balance is
 * $0") never reaches the user. Client-facing actions therefore return their
 * failure as data via `attempt`, and callers turn it back into a local Error
 * with `call` — so existing `try { … } catch (e) { e.message }` code keeps
 * working, now with the real message.
 *
 * Plain module on purpose (NO "use server"): it is imported from both the
 * server action modules and client components.
 */

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** Next.js uses thrown errors for redirect()/notFound(); those must propagate. */
function isNextControlFlow(e: unknown): boolean {
  const digest = (e as { digest?: unknown } | null)?.digest;
  return typeof digest === "string" && (digest.startsWith("NEXT_") || digest === "DYNAMIC_SERVER_USAGE");
}

/** Run an action body, returning failures as `{ ok: false, error }`. */
export async function attempt<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    if (isNextControlFlow(e)) throw e;
    console.error("[action]", e);
    const message = e instanceof Error && e.message ? e.message : "Something went wrong. Please try again.";
    return { ok: false, error: message };
  }
}

/** Turn an ActionResult back into a value, throwing a local Error on failure. */
export function unwrap<T>(r: ActionResult<T>): T {
  // An action that ended in redirect() resolves with nothing on the client
  // while the router navigates away: that is success, not a failure.
  if (r === undefined) return undefined as T;
  if (!r || typeof r !== "object" || !("ok" in r)) {
    throw new Error("Unexpected server response. Please refresh and try again.");
  }
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

/** `await call(someAction(args))` — resolves to the data or throws with the real message. */
export async function call<T>(p: Promise<ActionResult<T>>): Promise<T> {
  return unwrap(await p);
}
