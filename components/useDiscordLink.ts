"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { recheckDiscordMembership } from "@/lib/actions";
import { call } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/client";

/** What the layout knows about this clipper's Discord. Both are needed to post. */
export type DiscordState = { linked: boolean; inGuild: boolean };

/**
 * Linking Discord and re-checking server membership, for the header button,
 * the Settings card and the connect screen. Success and failure both come back
 * through /auth/callback to `returnTo`, which must be Settings or the connect
 * screen: those are the two places that show a link error.
 */
export function useDiscordLink(returnTo = "/dashboard/settings") {
  const [busy, setBusy] = useState<"link" | "check" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const router = useRouter();

  // Coming Back from Discord can restore this page as it was left: busy.
  useEffect(() => {
    const restored = (e: PageTransitionEvent) => e.persisted && setBusy(null);
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  const link = useCallback(async () => {
    setBusy("link");
    setMessage(null);
    try {
      const supabase = await createClient();
      const { error } = await supabase.auth.linkIdentity({
        provider: "discord",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?via=discord&next=${encodeURIComponent(returnTo)}`,
          scopes: "identify email guilds.join",
        },
      });
      // No error: the browser is on its way to Discord, so stay busy.
      if (!error) return;
      setMessage(
        /already/i.test(error.message)
          ? "That Discord account is already linked to another Wondeed account."
          : error.message
      );
    } catch (e) {
      console.error("[discord] link failed:", e);
      setMessage("Couldn't open Discord. Check your connection and try again.");
    }
    setBusy(null);
  }, [returnTo]);

  async function recheck() {
    setBusy("check");
    setMessage(null);
    try {
      const s = await call(recheckDiscordMembership());
      setMessage(s.inGuild ? "You're in the server. You can post clips." : "We can't see you in the server yet.");
      router.refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Couldn't check right now.");
    } finally {
      setBusy(null);
    }
  }

  return { busy, message, link, recheck };
}
