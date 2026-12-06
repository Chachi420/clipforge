// Personal API keys for the MCP server. Server-only.
//
// Format: "wnd_" + 32 random bytes (base64url). Only the SHA-256 hash is
// stored (api_keys.key_hash); the plain key is shown to the clipper once.
import { createHash, randomBytes } from "node:crypto";
import { createServiceClient } from "./supabase/service";

export const API_KEY_PREFIX = "wnd_";
export const MAX_KEYS_PER_USER = 10;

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
  scopes: string[];
}

/** Resolve a bearer key to its owner. Returns null for unknown, revoked or
 *  suspended. Also stamps last_used_at (at most once a minute). */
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

  const last = row.last_used_at ? new Date(row.last_used_at).getTime() : 0;
  if (Date.now() - last > 60_000) {
    // Fire and forget: never block a tool call on bookkeeping.
    svc.from("api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", row.id)
      .then(({ error: e }) => { if (e) console.error("[api-keys] touch failed:", e.message); });
  }
  return { userId: row.user_id, keyId: row.id, scopes: row.scopes ?? ["read"] };
}
