"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Button, Card } from "@/components/ui";
import { useRouter } from "next/navigation";
import type { AuthProvider } from "@/lib/types";
import { DiscordLogo } from "@/components/DiscordLogo";
import AuthErrorNote from "@/components/AuthErrorNote";

// NEXT_PUBLIC_ vars are inlined at build time, so this is client-safe.
const isLive = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.3-2.3H12v4.5h6.5c-.1 1.1-.8 2.7-2.4 3.8l-.1.1 3.5 2.7.2.1c2.2-2 3.8-5 3.8-8.9z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.8-2.9c-1 .7-2.4 1.2-4.1 1.2-3.1 0-5.8-2.1-6.8-5l-.1.1-3.7 2.9-.1.1C3.3 21.3 7.3 24 12 24z" />
      <path fill="#FBBC05" d="M5.2 14.4c-.2-.7-.4-1.5-.4-2.4s.1-1.7.4-2.4l-.1-.1-3.7-2.9-.1.1C.5 8.3 0 10.1 0 12s.5 3.7 1.3 5.3l3.9-2.9z" />
      <path fill="#EA4335" d="M12 4.7c1.8 0 3 .8 3.7 1.4l3.3-3.2C17.9 1.1 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.7l3.9 2.9c1-2.9 3.7-4.9 6.8-4.9z" />
    </svg>
  );
}

/** Where to land after sign-in, from ?next= (same-site paths only). */
function nextPath(): string | null {
  const n = new URLSearchParams(window.location.search).get("next");
  return n && n.startsWith("/") && !n.startsWith("//") && !n.includes("\\") ? n : null;
}

/**
 * Clipper sign-in (brief §11). Centered monochrome card, one action.
 * Helper copy says what happens next.
 */
export default function LoginPage() {
  const [loading, setLoading] = useState<AuthProvider | null>(null);
  const [failed, setFailed] = useState(false);
  const router = useRouter();

  // Fetch the sign-in code once the page is up, so a click doesn't wait for it.
  useEffect(() => {
    if (isLive) createClient().catch(() => {});
  }, []);

  async function signIn(provider: AuthProvider) {
    if (!isLive) {
      // Demo mode: no Supabase configured — go straight to the dashboard.
      router.push(nextPath() ?? "/dashboard");
      return;
    }
    setLoading(provider);
    setFailed(false);
    const next = nextPath();
    const nextQs = next ? `next=${encodeURIComponent(next)}` : "";
    try {
      const supabase = await createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options:
          provider === "discord"
            ? {
                // guilds.join: Wondeed adds you to its Discord server on sign-in.
                redirectTo: `${window.location.origin}/auth/callback?via=discord${nextQs ? "&" + nextQs : ""}`,
                scopes: "identify email guilds.join",
              }
            : { redirectTo: `${window.location.origin}/auth/callback${nextQs ? "?" + nextQs : ""}` },
      });
      if (error) throw error;
      // No error: the browser is on its way, so the button stays busy.
    } catch (e) {
      console.error("[login] sign-in failed to start:", e);
      setFailed(true);
      setLoading(null);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-paper px-4 py-10">
      <Card className="w-full max-w-md p-8 text-center">
        <Link href="/" className="font-display text-lg font-bold tracking-tight text-ink">
          WONDEED
        </Link>
        <h1 className="display mt-4 text-2xl">Sign in as a clipper</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          Sign in with Discord — it also gets you into the Wondeed server, where
          campaigns, payouts and support live. Next: pick a
          campaign and post your first clip.
        </p>
        <div className="mt-8 space-y-3">
          <Button
            variant="primary"
            onClick={() => signIn("discord")}
            disabled={loading !== null}
            className="w-full py-3"
          >
            <DiscordLogo /> {loading === "discord" ? "Redirecting…" : "Continue with Discord"}
          </Button>
          <Button onClick={() => signIn("google")} disabled={loading !== null} variant="outline" className="w-full py-3">
            <GoogleLogo /> {loading === "google" ? "Redirecting…" : "Continue with Google"}
          </Button>
        </div>
        <p className="mt-3 text-xs text-ink-faint">
          Signed up with Google? You can keep using it — just link Discord in
          Settings before posting clips.
        </p>
        <AuthErrorNote />
        {failed && (
          <p role="alert" className="mt-4 text-sm text-status-error">
            Couldn&apos;t start the sign-in. Check your connection and try again.
          </p>
        )}
        {!isLive && (
          <p className="mt-4 rounded-md border border-status-warning/25 bg-status-warning/10 px-3 py-2 text-xs text-ink-soft">
            Demo mode: Supabase isn&apos;t configured, so this signs you into a demo dashboard.
          </p>
        )}
        <div className="mt-6 border-t border-line/10 pt-4 text-xs text-ink-faint">
          Are you a brand?{" "}
          <Link href="/brand/login" className="font-semibold text-ink-soft hover:text-ink">
            Sign in as a brand →
          </Link>
        </div>
      </Card>
    </div>
  );
}
