/**
 * "Act as user" context for the Discord bot.
 *
 * Website actions read the caller from the Supabase session cookie. Discord
 * interactions have no cookie, so the bot runs the SAME server actions inside
 * runAsUser(): lib/supabase/server.ts's createClient() then returns a client
 * authenticated as that user with a short-lived JWT. Row-level security and
 * every database trigger apply exactly as on the website — the bot gets no
 * extra powers.
 *
 * The JWT is signed with the project's JWT secret (SUPABASE_JWT_SECRET,
 * Supabase → Project Settings → JWT Keys → Legacy JWT secret).
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { createClient as createSupabaseClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { createServiceClient } from "./supabase/service";
import { mintUserJwt } from "./jwt";

export { mintUserJwt };

type Actor = { user: User; client: SupabaseClient };

const store = new AsyncLocalStorage<Actor>();

export function getActor(): Actor | null {
  return store.getStore() ?? null;
}

export function botActingConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_JWT_SECRET &&
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

/** Run fn as the given Wondeed user (RLS-enforced). */
export async function runAsUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const secret = process.env.SUPABASE_JWT_SECRET;
  const svc = createServiceClient();
  if (!secret || !svc) throw new Error("The Wondeed bot isn't fully configured yet.");
  const { data, error } = await svc.auth.admin.getUserById(userId);
  if (error || !data.user) throw new Error("Wondeed account not found.");
  const user = data.user;
  const client = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { headers: { Authorization: `Bearer ${mintUserJwt(user, secret)}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    }
  );
  // Server actions call auth.getUser() to learn who is acting. Answer with
  // the user loaded via the admin API above (includes identities/providers,
  // which the admin gate in lib/admin.ts checks).
  (client.auth as any).getUser = async () => ({ data: { user }, error: null });
  return store.run({ user, client }, fn);
}
