import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { dashboardPath } from "./lib/discord/connect-gate.ts";

const hasSupabase = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

export async function middleware(request: NextRequest) {
  // Demo mode (no Supabase configured): let everything through.
  if (!hasSupabase) return NextResponse.next();

  const { pathname } = request.nextUrl;

  // Safety net: if Supabase drops the OAuth code on a page other than the
  // callback (happens when the redirect URL isn't in the Supabase allowlist),
  // forward it so the login actually completes instead of stranding the user
  // on a page with a dead ?code= param.
  if (request.nextUrl.searchParams.has("code") && pathname !== "/auth/callback") {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/callback";
    return NextResponse.redirect(url);
  }

  // Expose the pathname to server components (layouts can't read it directly).
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", pathname);
  requestHeaders.set("x-search", request.nextUrl.search);

  // Every cookie change Supabase asks for (a token refresh, or clearing a dead
  // session). It is applied to the request the page sees AND to whichever
  // response we return, redirects included: a response without it leaves the
  // browser on a spent refresh token, and reusing that gets the session revoked.
  type CookieOptions = Parameters<ReturnType<typeof NextResponse.next>["cookies"]["set"]>[2];
  const cookieChanges = new Map<string, { value: string; options?: CookieOptions }>();
  const changeCookie = (name: string, value: string, options?: CookieOptions) => {
    if (value) request.cookies.set(name, value);
    else request.cookies.delete(name);
    requestHeaders.set("cookie", request.headers.get("cookie") ?? "");
    cookieChanges.set(name, { value, options });
  };
  const withCookies = <T extends NextResponse>(res: T): T => {
    cookieChanges.forEach(({ value, options }, name) => {
      if (value) res.cookies.set(name, value, options);
      else res.cookies.delete(name);
    });
    return res;
  };

  // Fetch with a hard timeout: a stale/invalid session (e.g. user deleted
  // server-side) makes Supabase's token refresh hang for ~16s, which shows
  // as a stuck loading screen. Fail fast instead.
  const fetchWithTimeout: typeof fetch = (url, init) =>
    fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(3000) });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: fetchWithTimeout },
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet: { name: string; value: string; options?: CookieOptions }[]) =>
          toSet.forEach(({ name, value, options }) => changeCookie(name, value, options)),
      },
    }
  );

  // getClaims() checks the JWT signature locally against the project's
  // ES256 public key (JWKS, cached per instance), so a normal click makes
  // no Supabase round trip from the edge to Seoul. It only goes to the
  // network to refresh an expired token, or falls back to getUser() if a
  // token is still signed with the legacy HS256 secret. Pages still call
  // getUser() in their layouts, so revoked sessions are caught there.
  let user: { id: string } | null = null;
  try {
    const { data } = await supabase.auth.getClaims();
    user = data?.claims.sub ? { id: data.claims.sub } : null;
  } catch {
    // Stale/broken session (e.g. user was deleted server-side): drop the
    // dead cookies so the visitor gets a clean logged-out state instead of
    // crashing or looping.
    user = null;
    for (const c of request.cookies.getAll()) {
      if (c.name.startsWith("sb-")) changeCookie(c.name, "");
    }
  }

  if (!user && (pathname.startsWith("/dashboard") ||
      (pathname.startsWith("/brand") && pathname !== "/brand/login"))) {
    const login = new URL(pathname.startsWith("/brand") ? "/brand/login" : "/login", request.url);
    // Come back to the page they asked for (e.g. /dashboard/agents) after sign-in.
    if (pathname.startsWith("/dashboard") && pathname !== "/dashboard") login.searchParams.set("next", pathname + request.nextUrl.search);
    return withCookies(NextResponse.redirect(login));
  }
  // Logged-in users hitting the clipper login page go to their home.
  // Brand login is deliberately left alone: a logged-in non-brand user who
  // explicitly chose "sign in as a brand" gets an explanation + account
  // switcher on the page instead of a confusing silent redirect.
  // Before sending a signed-in user away from /login, ask Auth whether the
  // session is still alive: getClaims() only proves the token is signed by us,
  // so a revoked session (deleted user, signed out elsewhere) would bounce
  // /login -> /dashboard (layout getUser() fails) -> /login until the token
  // expires. Only signed-in visits to /login pay this round trip.
  if (user && pathname === "/login" && (await supabase.auth.getUser()).data.user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();
    const next = request.nextUrl.searchParams.get("next");
    const isBrand = (profile as any)?.role === "brand";
    const dest = isBrand
      ? "/brand"
      : dashboardPath(next);
    return withCookies(NextResponse.redirect(new URL(dest, request.url)));
  }
  return withCookies(NextResponse.next({ request: { headers: requestHeaders } }));
}

// Every route whose server components read auth must run the middleware,
// prefetches included: it is the only place an expired session can be
// refreshed AND saved. A layout that renders without it refreshes with the
// refresh token, can't save the new one, and the spent token later gets the
// whole session revoked (random logouts). getClaims() is a local JWT check,
// so the cost per prefetch is small. (Inline literals only: Next reads this
// config statically at build time and ignores variables.)
export const config = {
  matcher: [
    // "/" is public and reads neither auth nor x-pathname, so only run here
    // for the stray-OAuth-code forward; plain visits skip the middleware.
    { source: "/", has: [{ type: "query", key: "code" }] },
    "/dashboard/:path*",
    "/admin/:path*",
    "/login",
    "/brand/:path*",
  ],
};
