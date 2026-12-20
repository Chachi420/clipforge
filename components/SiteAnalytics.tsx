"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";

/** Team pages, so internal visits don't inflate the visitor counts (#119). */
const INTERNAL = /^\/(admin|debug-login)(\/|$)/;

function dropInternal(event: BeforeSendEvent): BeforeSendEvent | null {
  return INTERNAL.test(new URL(event.url).pathname) ? null : event;
}

/** Client wrapper: a server layout can't pass the beforeSend function itself. */
export function SiteAnalytics() {
  return <Analytics beforeSend={dropInternal} />;
}
