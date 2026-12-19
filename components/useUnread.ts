"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { getUnreadNotificationCount } from "@/app/dashboard/notifications/actions";

const RECHECK_MS = 60_000;
const INBOX = "/dashboard/notifications";

/** A new object on every server render, so a count that went up in the browser
 *  and back down on the server is still noticed. Null: it couldn't be read. */
export type Unread = { count: number | null };

/**
 * Unread notifications for the bell, kept by the dashboard shell so moving
 * between pages costs nothing. Starts from the layout's count and looks again
 * on a page change or a return to the tab, at most once a minute. A look that
 * fails keeps the last number; null means no look has worked yet.
 */
export function useUnread(fromServer: Unread): number | null {
  const [count, setCount] = useState(fromServer.count);
  const checkedAt = useRef(0);
  const pathname = usePathname();

  // Runs before the recheck below, so a fresh count from the layout counts as a look.
  useEffect(() => {
    if (fromServer.count === null) return;
    setCount(fromServer.count);
    checkedAt.current = Date.now();
  }, [fromServer]);

  useEffect(() => {
    // The inbox marks everything read as it opens (MarkRead), so the bell clears there.
    if (pathname === INBOX) {
      setCount(0);
      checkedAt.current = Date.now();
      return;
    }
    const recheck = () => {
      if (document.hidden || Date.now() - checkedAt.current < RECHECK_MS) return;
      checkedAt.current = Date.now();
      getUnreadNotificationCount().then(setCount, (e) => console.error("[bell] count failed:", e));
    };
    recheck();
    document.addEventListener("visibilitychange", recheck);
    return () => document.removeEventListener("visibilitychange", recheck);
  }, [pathname]);

  return count;
}
