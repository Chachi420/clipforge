"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { recheckDiscordMembership } from "@/lib/actions";
import { call } from "@/lib/action-result";

/** What the layout knows about this clipper's Discord. Both are needed to post. */
export type DiscordState = { linked: boolean; inGuild: boolean };

/**
 * Linking Discord and re-checking server membership, for the header button
 * and the Settings card. A failed link comes back through /auth/callback,
 * which relies on next=/dashboard/settings to show the reason there.
 */
export function useDiscordLink() {
  const [busy, setBusy] = useState<"link" | "check" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const router = useRouter();

  async function link() {
    setBusy("link");
    setMessage(null);
    try {
      // Loaded on click: the button is on every dashboard page, and the
      // Supabase browser client is only needed to start the Discord link.
      const { createClient } = await import("@/lib/supabase/client");
      const { error } = await createClient().auth.linkIdentity({
        provider: "discord",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?via=discord&next=/dashboard/settings`,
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
  }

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
