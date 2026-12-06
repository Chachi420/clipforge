/** HS256 Supabase user JWT (see lib/actor.ts). No imports: unit-testable. */
import { createHmac } from "node:crypto";

type JwtUser = { id: string; email?: string | null; app_metadata?: unknown; user_metadata?: unknown };

const b64url = (b: Buffer | string) =>
  Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export function mintUserJwt(user: JwtUser, secret: string, ttlSec = 300): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({
      aud: "authenticated",
      role: "authenticated",
      sub: user.id,
      email: user.email ?? "",
      app_metadata: user.app_metadata ?? {},
      user_metadata: user.user_metadata ?? {},
      iat: now,
      exp: now + ttlSec,
      is_anonymous: false,
    })
  );
  const sig = b64url(createHmac("sha256", secret).update(`${header}.${payload}`).digest());
  return `${header}.${payload}.${sig}`;
}
