"use client";

import { useEffect } from "react";
import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";
import { SOURCE_COOKIE, cleanSource } from "@/lib/funnel";

/** Team pages, so internal visits don't inflate the visitor counts (#119). */
const INTERNAL = /^\/(admin|debug-login)(\/|$)/;
const SOURCE_MAX_AGE_S = 30 * 86_400;

function dropInternal(event: BeforeSendEvent): BeforeSendEvent | null {
  return INTERNAL.test(new URL(event.url).pathname) ? null : event;
}

/**
 * First touch only: remember where this visitor first came from (utm_source,
 * else the referring site). The sign-in callback saves it with the sign_in
 * event, which feeds the funnel at /admin/funnel.
 */
function rememberSource() {
  if (document.cookie.split("; ").some((c) => c.startsWith(`${SOURCE_COOKIE}=`))) return;
  const utm = new URLSearchParams(location.search).get("utm_source");
  let referrer: string | null = null;
  try {
    const host = document.referrer ? new URL(document.referrer).hostname : "";
    referrer = host && host !== location.hostname && !host.endsWith(".wondeed.com") ? host : null;
  } catch {
    referrer = null; // unparseable referrer: treat the visit as direct
  }
  const source = cleanSource(utm) ?? cleanSource(referrer) ?? "direct";
  document.cookie = `${SOURCE_COOKIE}=${source}; path=/; max-age=${SOURCE_MAX_AGE_S}; samesite=lax; secure`;
}

/** Client wrapper: a server layout can't pass the beforeSend function itself. */
export function SiteAnalytics() {
  useEffect(rememberSource, []);
  return <Analytics beforeSend={dropInternal} />;
}
