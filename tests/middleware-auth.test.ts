/**
 * Middleware auth: getClaims() must verify tokens locally (no Auth round
 * trip on a normal dashboard click), and /login must not bounce a revoked
 * session to /dashboard (which would loop: layout getUser() -> /login).
 * Runs the real middleware against a local fake Supabase Auth that signs
 * tokens with a real ES256 key.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { generateKeyPairSync, sign } from "node:crypto";
import * as nodeModule from "node:module";

// Next has no "exports" map, so plain Node ESM can't resolve "next/server".
// registerHooks (Node 22.15+) is newer than the installed @types/node 20, and
// next build typechecks tests/, so type it here instead of importing it.
type ResolveHook = (spec: string, ctx: unknown, next: (spec: string, ctx: unknown) => unknown) => unknown;
const { registerHooks } = nodeModule as unknown as { registerHooks(hooks: { resolve: ResolveHook }): void };
registerHooks({
  resolve: (spec, ctx, next) => next(spec === "next/server" ? "next/server.js" : spec, ctx),
});

const USER_ID = "00000000-0000-4000-8000-000000000001";
const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-kid", alg: "ES256", use: "sig" };

const b64url = (s: string | Buffer) => Buffer.from(s).toString("base64url");
function accessToken(ttl = 3600) {
  const header = b64url(JSON.stringify({ alg: "ES256", kid: "test-kid", typ: "JWT" }));
  const exp = Math.floor(Date.now() / 1000) + ttl;
  const payload = b64url(JSON.stringify({ sub: USER_ID, exp, aud: "authenticated", role: "authenticated" }));
  const sig = sign("sha256", Buffer.from(`${header}.${payload}`), { key: privateKey, dsaEncoding: "ieee-p1363" });
  return `${header}.${payload}.${b64url(sig)}`;
}

let server: Server;
let userCalls = 0;
let sessionAlive = true;
let middleware: (req: any) => Promise<Response>;
let NextRequest: any;
let cookie: string;
let refreshCalls = 0;
let refreshedToken = "";

function sessionJson(access_token: string, refresh_token: string, ttl = 3600) {
  return {
    access_token,
    refresh_token,
    token_type: "bearer",
    expires_in: ttl,
    expires_at: Math.floor(Date.now() / 1000) + ttl,
    user: { id: USER_ID, aud: "authenticated", role: "authenticated" },
  };
}
const sessionCookie = (s: object) => `sb-127-auth-token=base64-${b64url(JSON.stringify(s))}`;

before(async () => {
  server = createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url?.startsWith("/auth/v1/.well-known/jwks.json")) return res.end(JSON.stringify({ keys: [jwk] }));
    if (req.url?.startsWith("/auth/v1/user")) {
      userCalls++;
      if (!sessionAlive) {
        res.statusCode = 403;
        return res.end(JSON.stringify({ code: 403, error_code: "session_not_found", msg: "Session not found" }));
      }
      return res.end(JSON.stringify({ id: USER_ID, aud: "authenticated", role: "authenticated" }));
    }
    if (req.url?.startsWith("/auth/v1/token")) {
      refreshCalls++;
      return res.end(JSON.stringify(sessionJson(refreshedToken, "r2")));
    }
    if (req.url?.startsWith("/rest/v1/profiles")) return res.end(JSON.stringify({ role: "clipper" }));
    res.statusCode = 404;
    res.end("{}");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as { port: number };
  process.env.NEXT_PUBLIC_SUPABASE_URL = `http://127.0.0.1:${port}`;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
  // Env must be set before import: middleware reads it at module load.
  ({ middleware } = await import("../middleware.ts"));
  ({ NextRequest } = await import("next/server"));
  const session = {
    access_token: accessToken(),
    refresh_token: "r",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: USER_ID, aud: "authenticated", role: "authenticated" },
  };
  cookie = `sb-127-auth-token=base64-${b64url(JSON.stringify(session))}`;
});

after(() => server.close());

const hit = (path: string) => middleware(new NextRequest(`http://localhost${path}`, { headers: { cookie } }));

describe("middleware scope", () => {
  // The homepage has no auth and reads no x-pathname, so middleware must only
  // run on "/" for the stray ?code= forward, keeping plain visits off the
  // function path. (A bare "/" string in the matcher would run it on every visit.)
  it("runs on / only when ?code= is present", async () => {
    const { config } = await import("../middleware.ts");
    const matchers = config.matcher as unknown[];
    assert.ok(!matchers.includes("/"), "bare '/' matcher runs middleware on every homepage visit");
    const home = matchers.find((m: any) => m?.source === "/") as any;
    assert.deepEqual(home?.has, [{ type: "query", key: "code" }]);
  });

  it("still forwards a stray OAuth code on / to the callback", async () => {
    const res = await hit("/?code=abc");
    const loc = new URL(res.headers.get("location") ?? "", "http://x");
    assert.equal(loc.pathname, "/auth/callback");
    assert.equal(loc.searchParams.get("code"), "abc");
  });
});

describe("middleware auth", () => {
  it("lets a valid token into /dashboard without calling Auth", async () => {
    userCalls = 0;
    const res = await hit("/dashboard/teams");
    assert.equal(res.headers.get("location"), null);
    assert.equal(userCalls, 0);
  });

  it("sends a live session on /login to /dashboard", async () => {
    sessionAlive = true;
    const res = await hit("/login");
    assert.equal(new URL(res.headers.get("location") ?? "", "http://x").pathname, "/dashboard");
  });

  it("keeps a revoked session on /login (no redirect loop)", async () => {
    sessionAlive = false;
    const res = await hit("/login");
    assert.equal(res.headers.get("location"), null);
  });
});

describe("middleware sign-in detour", () => {
  // The bot's Start clipping button opens /dashboard/connect-discord?start=1.
  // Losing the query on the way through /login would lose the auto-start.
  it("keeps the query string in next", async () => {
    const res = await middleware(new NextRequest("http://localhost/dashboard/connect-discord?start=1"));
    const loc = new URL(res.headers.get("location") ?? "", "http://x");
    assert.equal(loc.pathname, "/login");
    assert.equal(loc.searchParams.get("next"), "/dashboard/connect-discord?start=1");
  });
});

describe("middleware ?next= for signed-in visitors", () => {
  for (const next of ["/dashboard/..//evil.test", "/dashboard/%2e%2e//evil.test", "//evil.test"]) {
    it(`never leaves the dashboard for ${next}`, async () => {
      sessionAlive = true;
      const res = await hit(`/login?next=${encodeURIComponent(next)}`);
      assert.equal(new URL(res.headers.get("location") ?? "", "http://x").pathname, "/dashboard");
    });
  }
});

describe("middleware token refresh", () => {
  // Access tokens expire hourly. Middleware is the only place that can refresh
  // and write cookies, so the page and server actions behind it must see the
  // refreshed token. If they get the old one, getUser() fails and the user is
  // bounced to /login (or an action like "Verify now" redirects to /login).
  it("forwards the refreshed token to the page, not the expired one", async () => {
    refreshedToken = accessToken();
    refreshCalls = 0;
    const expired = sessionCookie(sessionJson(accessToken(-60), "r1", -60));
    const res = await middleware(
      new NextRequest("http://localhost/dashboard/accounts", { headers: { cookie: expired } })
    );
    assert.equal(res.headers.get("location"), null, "expired-but-refreshable session must not be sent to /login");
    assert.equal(refreshCalls, 1);
    // What the page/server action receives vs what the browser is told to store.
    const refreshTokenIn = (c: string) =>
      JSON.parse(Buffer.from(decodeURIComponent(c).split("base64-")[1].split(";")[0], "base64url").toString()).refresh_token;
    assert.equal(refreshTokenIn(res.headers.get("set-cookie") ?? ""), "r2");
    assert.equal(
      refreshTokenIn(res.headers.get("x-middleware-request-cookie") ?? ""),
      "r2",
      "page request still carries the expired session"
    );
  });
});

describe("middleware token refresh on redirects", () => {
  // A redirect is a new response: if it doesn't carry the refreshed cookies,
  // the browser keeps the spent refresh token.
  it("keeps the refreshed session when /login redirects a signed-in user", async () => {
    refreshedToken = accessToken();
    sessionAlive = true;
    const expired = sessionCookie(sessionJson(accessToken(-60), "r1", -60));
    const res = await middleware(new NextRequest("http://localhost/login", { headers: { cookie: expired } }));
    assert.equal(new URL(res.headers.get("location") ?? "", "http://x").pathname, "/dashboard");
    const setCookie = decodeURIComponent(res.headers.get("set-cookie") ?? "");
    const stored = JSON.parse(Buffer.from(setCookie.split("base64-")[1].split(";")[0], "base64url").toString());
    assert.equal(stored.refresh_token, "r2", "redirect dropped the refreshed session");
  });
});

describe("middleware coverage", () => {
  // Server components can't save a refreshed session; only middleware can.
  // Any auth-reading route it skips (incl. prefetches) burns the refresh token.
  it("runs on every auth-reading area, prefetches included", async () => {
    const { config } = await import("../middleware.ts");
    const matchers = config.matcher as unknown[];
    for (const area of ["/dashboard/:path*", "/admin/:path*", "/brand/:path*", "/login"]) {
      assert.ok(matchers.includes(area), `${area} must be a plain matcher (no prefetch exclusion)`);
    }
  });
});
