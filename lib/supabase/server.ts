import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getActor } from "../actor";

export function createClient() {
  // Discord bot acting as a linked user (see lib/actor.ts): same RLS, no cookie.
  const actor = getActor();
  if (actor) return actor.client as unknown as ReturnType<typeof createServerClient>;

  const cookieStore = cookies();

  // Hard timeout on all Supabase calls: a stale/invalid session can make
  // the client hang for ~16s retrying, surfacing as a stuck loading screen.
  // A caller's own .abortSignal() wins; otherwise 3s (the function runs in
  // Seoul next to the DB, so a healthy query is tens of ms).
  const fetchWithTimeout: typeof fetch = (url, init) =>
    fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(3000) });

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: fetchWithTimeout },
      auth: {
        // Server components only read the session; never try to refresh it.
        // Refresh attempts with stale/invalid tokens hang instead of failing.
        autoRefreshToken: false,
        persistSession: false,
      },
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (
          toSet: { name: string; value: string; options?: CookieOptions }[]
        ) => {
          // Server components can't write cookies. Without this catch the
          // throw escapes getUser() and a signed-in user reads as signed out.
          // Middleware refreshes first on every route that reads auth, so
          // nothing is lost here.
          try {
            toSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            /* render-time call: middleware owns the refresh */
          }
        },
      },
    }
  );
}
