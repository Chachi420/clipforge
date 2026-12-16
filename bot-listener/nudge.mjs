export const DAY_MS = 24 * 60 * 60 * 1000;
export const LINKED_RECHECK_MS = 60 * 60 * 1000;

/**
 * Returns shouldNudge(message): true when this message deserves the
 * "Start clipping" reply. Throws if isLinked throws, having changed nothing.
 *
 * ponytail: memory only, so a restart can nudge someone twice in a day and
 * this assumes one running instance. Move to the database if either matters.
 */
export function createNudger({ isLinked, now = Date.now }) {
  const quietUntil = new Map();
  return async function shouldNudge({ userId, inOurServer, bot, system, staff }) {
    if (!inOurServer || bot || system || staff) return false;
    if ((quietUntil.get(userId) ?? 0) > now()) return false;
    // Claimed before the await, so two messages at once get one reply.
    quietUntil.set(userId, now() + DAY_MS);
    try {
      if (!(await isLinked(userId))) return true;
      quietUntil.set(userId, now() + LINKED_RECHECK_MS);
      return false;
    } catch (e) {
      quietUntil.delete(userId);
      throw e;
    }
  };
}
