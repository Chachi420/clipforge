"use server";

// Server actions behind Settings → AI agents. The session decides whose keys
// these are; writes go through the service role, always scoped by user_id.
import { revalidatePath } from "next/cache";
import { createClient } from "./supabase/server";
import { createServiceClient } from "./supabase/service";
import { MAX_KEYS_PER_USER, generateApiKey } from "./api-keys";

export interface ApiKeyRow {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

async function sessionUserId(): Promise<string> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new Error("Demo mode: connect Supabase to enable API keys.");
  }
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Please sign in again.");
  return user.id;
}

function svcOrThrow() {
  const svc = createServiceClient();
  if (!svc) throw new Error("API keys are temporarily unavailable. Please try again shortly.");
  return svc;
}

export async function listApiKeys(): Promise<ApiKeyRow[]> {
  const userId = await sessionUserId();
  const { data, error } = await svcOrThrow()
    .from("api_keys")
    .select("id, name, key_prefix, created_at, last_used_at")
    .eq("user_id", userId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not load your keys.");
  return (data ?? []).map((r: any) => ({
    id: r.id, name: r.name, prefix: r.key_prefix,
    createdAt: r.created_at, lastUsedAt: r.last_used_at,
  }));
}

/** Creates a key and returns the plain value. It is never retrievable again. */
export async function createApiKey(name: string): Promise<{ key: string; row: ApiKeyRow }> {
  const userId = await sessionUserId();
  const clean = name.trim().slice(0, 60) || "My agent";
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
    .insert({ user_id: userId, name: clean, key_prefix: prefix, key_hash: hash })
    .select("id, name, key_prefix, created_at, last_used_at")
    .single();
  if (error || !data) {
    console.error("[api-keys] create failed:", error?.message);
    throw new Error("Could not create the key. Please try again.");
  }
  revalidatePath("/dashboard/settings");
  return {
    key,
    row: { id: data.id, name: data.name, prefix: data.key_prefix, createdAt: data.created_at, lastUsedAt: data.last_used_at },
  };
}

export async function revokeApiKey(id: string): Promise<void> {
  const userId = await sessionUserId();
  const { error } = await svcOrThrow()
    .from("api_keys")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) throw new Error("Could not revoke the key.");
  revalidatePath("/dashboard/settings");
}
