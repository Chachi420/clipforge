// Personal API keys for the MCP server. Server-only.
//
// Format: "wnd_" + 32 random bytes (base64url). Only the SHA-256 hash is
// stored (api_keys.key_hash); the plain key is shown to its owner once.
//
// A key belongs to one role, stored in api_keys.scopes:
//   clipper → ["read"]        the owner's own clipper data
//   brand   → ["brand:read"]  the owner's brand and its campaigns
//   admin   → ["admin:read"]  platform-wide read (admin account only)
// The role is re-checked on EVERY request, so a brand that is suspended or
// an account that stops being the admin loses access immediately.
import { createHash, randomBytes } from "node:crypto";
import { createServiceClient } from "./supabase/service";
import { isAdminUser } from "./admin";

export const API_KEY_PREFIX = "wnd_";
export const MAX_KEYS_PER_USER = 10;

export type KeyRole = "clipper" | "brand" | "admin";

export const ROLE_SCOPE: Record<KeyRole, string> = {
  clipper: "read",
  brand: "brand:read",
  admin: "admin:read",
};

export function roleFromScopes(scopes: string[] | null | undefined): KeyRole {
  const s = scopes ?? [];
  if (s.includes(ROLE_SCOPE.admin)) return "admin";
  if (s.includes(ROLE_SCOPE.brand)) return "brand";
  return "clipper";
}

export function generateApiKey(): { key: string; prefix: string; hash: string } {
  const key = API_KEY_PREFIX + randomBytes(32).toString("base64url");
  return { key, prefix: key.slice(0, 12), hash: hashApiKey(key) };
}

export function hashApiKey(key: string): string {
  return createHash("sha256").update(key, "utf8").digest("hex");
}

export interface ApiKeyPrincipal {
  userId: string;
  keyId: string;
  role: KeyRole;
  /** Set for brand keys: the brand the owner runs. */
  brandId?: string;
}

/** Resolve a bearer key to its owner and role. Returns null for unknown,
 *  revoked, suspended, or a role the owner no longer holds. Also stamps
 *  last_used_at (at most once a minute). */
export async function authenticateApiKey(key: string): Promise<ApiKeyPrincipal | null> {
  if (!key.startsWith(API_KEY_PREFIX) || key.length < 20 || key.length > 200) return null;
  const svc = createServiceClient();
  if (!svc) return null;

  const { data, error } = await svc
    .from("api_keys")
    .select("id, user_id, scopes, revoked_at, last_used_at, profiles!inner(status)")
    .eq("key_hash", hashApiKey(key))
    .maybeSingle();
  if (error) {
    console.error("[api-keys] lookup failed:", error.message);
    return null;
  }
  const row = data as any;
  if (!row || row.revoked_at) return null;
  const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
  if (profile?.status === "suspended") return null;

  const role = roleFromScopes(row.scopes);
  const principal: ApiKeyPrincipal = { userId: row.user_id, keyId: row.id, role };

  if (role === "brand") {
    const { data: brand } = await svc
      .from("brands").select("id, status").eq("owner_id", row.user_id).maybeSingle();
    if (!brand || (brand as any).status === "suspended") return null;
    principal.brandId = (brand as any).id;
  } else if (role === "admin") {
    // Same rule as the admin panel (lib/admin.ts): the one admin email,
    // confirmed, signed in with Google. Checked against auth, not the key.
    const { data: auth, error: authErr } = await svc.auth.admin.getUserById(row.user_id);
    if (authErr || !isAdminUser(auth?.user as any)) return null;
  }

  const last = row.last_used_at ? new Date(row.last_used_at).getTime() : 0;
  if (Date.now() - last > 60_000) {
    // Fire and forget: never block a tool call on bookkeeping.
    svc.from("api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", row.id)
      .then(({ error: e }) => { if (e) console.error("[api-keys] touch failed:", e.message); });
  }
  return principal;
}
