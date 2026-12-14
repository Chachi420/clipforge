/**
 * The browser's Supabase client. Loaded on demand, because the library is
 * bigger than most pages and is only needed to sign in or upload a file.
 * @supabase/ssr hands back the same client every time.
 */
export async function createClient() {
  const { createBrowserClient } = await import("@supabase/ssr");
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}
