"use server";


import { attempt } from "./action-result";
// Server actions behind the "AI agents" pages (clipper dashboard, brand
// dashboard, admin panel). The session decides whose keys these are and which
// role a new key may have; writes go through the service role, always scoped
// by user_id.
import { revalidatePath } from "next/cache";
import { createClient } from "./supabase/server";
import { createServiceClient } from "./supabase/service";
import { isAdminUser } from "./admin";
import { MAX_KEYS_PER_USER, ROLE_SCOPE, generateApiKey, type KeyRole } from "./api-keys";

export interface ApiKeyRow {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

const PAGE: Record<KeyRole, string> = {
  clipper: "/dashboard/agents",
  brand: "/brand/agents",
  admin: "/admin/agents",
};

function assertRole(role: unknown): KeyRole {
  if (role === "clipper" || role === "brand" || role === "admin") return role;
  throw new Error("Unknown key type.");
}

function svcOrThrow() {
  const svc = createServiceClient();
  if (!svc) throw new Error("API keys are temporarily unavailable. Please try again shortly.");
  return svc;
}

/** The signed-in user, verified to hold `role`. */
async function sessionFor(role: KeyRole): Promise<string> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new Error("Demo mode: connect Supabase to enable API keys.");
  }
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Please sign in again.");

  if (role === "admin" && !isAdminUser(user)) throw new Error("Admin keys are for the admin account only.");
  if (role === "brand") {
    const { data: brand } = await svcOrThrow()
      .from("brands").select("id, status").eq("owner_id", user.id).maybeSingle();
    if (!brand) throw new Error("Brand keys are for brand accounts only.");
    if ((brand as any).status === "suspended") throw new Error("This brand is suspended.");
  }
  return user.id;
}

const COLUMNS = "id, name, key_prefix, created_at, last_used_at";
const toRow = (r: any): ApiKeyRow => ({
  id: r.id, name: r.name, prefix: r.key_prefix, createdAt: r.created_at, lastUsedAt: r.last_used_at,
});

export async function listApiKeys(role: KeyRole = "clipper"): Promise<ApiKeyRow[]> {
  role = assertRole(role);
  const userId = await sessionFor(role);
  const { data, error } = await svcOrThrow()
    .from("api_keys")
    .select(COLUMNS)
    .eq("user_id", userId)
    .contains("scopes", [ROLE_SCOPE[role]])
    .is("revoked_at", null)
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not load your keys.");
  return (data ?? []).map(toRow);
}

/** Creates a key and returns the plain value. It is never retrievable again. */
async function createApiKey__impl(name: string, role: KeyRole = "clipper"): Promise<{ key: string; row: ApiKeyRow }> {
  role = assertRole(role);
  const userId = await sessionFor(role);
  const clean = String(name ?? "").trim().slice(0, 60) || "My agent";
  const svc = svcOrThrow();

  const { count } = await svc
    .from("api_keys")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("revoked_at", null);
  if ((count ?? 0) >= MAX_KEYS_PER_USER) {
    throw new Error(`You can have up to ${MAX_KEYS_PER_USER} active keys. Revoke one first.`);
  }

  const { key, prefix, hash } = generateApiKey();
  const { data, error } = await svc
    .from("api_keys")
    .insert({ user_id: userId, name: clean, key_prefix: prefix, key_hash: hash, scopes: [ROLE_SCOPE[role]] })
    .select(COLUMNS)
    .single();
  if (error || !data) {
    console.error("[api-keys] create failed:", error?.message);
    throw new Error("Could not create the key. Please try again.");
  }
  revalidatePath(PAGE[role]);
  return { key, row: toRow(data) };
}

/** Revoking needs only a session: anyone may revoke their own keys. */
async function revokeApiKey__impl(id: string): Promise<void> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new Error("Demo mode: connect Supabase to enable API keys.");
  }
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Please sign in again.");
  const { error } = await svcOrThrow()
    .from("api_keys")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) throw new Error("Could not revoke the key.");
  for (const p of Object.values(PAGE)) revalidatePath(p);
}

// ── Client-facing wrappers ──────────────────────────────────
// Failures come back as data (see lib/action-result.ts) so the real
// message survives production builds. Callers: `await call(action(...))`.

export async function createApiKey(...args: Parameters<typeof createApiKey__impl>) {
  return attempt(() => createApiKey__impl(...args));
}

export async function revokeApiKey(...args: Parameters<typeof revokeApiKey__impl>) {
  return attempt(() => revokeApiKey__impl(...args));
}
