"use client";
import { useEffect } from "react";
import { markAllNotificationsRead } from "./actions";

/** Opening the inbox counts as seeing it. This runs in the browser, not in the
 *  page's server render, because hovering the bell loads that render early. */
export default function MarkRead() {
  useEffect(() => {
    markAllNotificationsRead().catch((e) => console.error("[notifications] mark read failed:", e));
  }, []);
  return null;
}
