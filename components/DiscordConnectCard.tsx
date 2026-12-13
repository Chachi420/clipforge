"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Card } from "@/components/ui";
import { DiscordLogo } from "@/components/DiscordLogo";
import { recheckDiscordMembership } from "@/lib/actions";
import { DISCORD_INVITE_URL } from "@/lib/discord-invite";
import { call } from "@/lib/action-result";
import { explainDiscordLinkError } from "@/lib/auth-callback-error";

/**
 * Discord link status + actions. Clippers must link Discord and be in the
 * Wondeed server before they can post clips.
 */
export default function DiscordConnectCard({
  linked,
  inGuild,
  username,
  compact = false,
  linkError = null,
}: {
  linked: boolean;
  inGuild: boolean;
  username: string | null;
  compact?: boolean;
  /** Why the last Link Discord failed, shown until the next action. */
  linkError?: string | null;
}) {
  const [busy, setBusy] = useState<"link" | "check" | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  // Why the last Link Discord failed: shown as an alert until the next try.
  const [failure, setFailure] = useState<string | null>(linkError ? explainDiscordLinkError(linkError) : null);
  const router = useRouter();

  async function link() {
    setBusy("link");
    setMsg(null);
    setFailure(null);
    // Loaded on click: this card renders on every dashboard page, and the
    // Supabase browser client is only needed to start the Discord link.
    const { createClient } = await import("@/lib/supabase/client");
    const supabase = createClient();
    const { error } = await supabase.auth.linkIdentity({
      provider: "discord",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?via=discord&next=/dashboard/settings`,
        scopes: "identify email guilds.join",
      },
    });
    if (error) {
      setBusy(null);
      setMsg(
        /already/i.test(error.message)
          ? "That Discord account is already linked to another Wondeed account."
          : error.message
      );
    }
  }

  async function recheck() {
    setBusy("check");
    setMsg(null);
    try {
      const s = await call(recheckDiscordMembership());
      setMsg(s.inGuild ? "You're in the server — you can post clips." : "We can't see you in the server yet.");
      router.refresh();
    } catch (e: any) {
      setMsg(e.message ?? "Couldn't check right now.");
    } finally {
      setBusy(null);
    }
  }

  const ready = linked && inGuild;

  return (
    <Card className={compact ? "p-4" : "p-6"}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 font-bold text-ink">
            <DiscordLogo /> Discord
            {ready ? <Badge tone="success">Ready to post</Badge> : <Badge tone="warning">{compact ? "Required" : "Required to post"}</Badge>}
          </h3>
          <p className="mt-1 text-sm text-ink-soft">
            {!linked
              ? compact
                ? "Link Discord and join our server to post clips."
                : "Link your Discord and join the Wondeed server before posting clips. Campaigns, submissions, payouts and support all work from the server too."
              : !inGuild
                ? compact
                  ? "Join the Wondeed server to start posting."
                  : `Linked as ${username ?? "your Discord account"}. Join the Wondeed server to start posting.`
                : `Linked as ${username ?? "your Discord account"} and in the Wondeed server. Use /submit, /clips and /earnings there.`}
          </p>
          {failure && (
            <p role="alert" className="mt-3 rounded-md border border-status-error/30 bg-status-error/10 px-3 py-2 text-sm text-ink">
              {failure}
            </p>
          )}
          {msg && <p className="mt-2 text-sm text-ink-faint">{msg}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {!linked && (
            <Button variant="primary" onClick={link} disabled={busy !== null}>
              {busy === "link" ? "Redirecting…" : "Link Discord"}
            </Button>
          )}
          {linked && !inGuild && (
            <a href={DISCORD_INVITE_URL} target="_blank" rel="noreferrer" className="glass-btn-primary inline-flex min-h-[44px] items-center px-5 py-2.5 text-sm font-semibold">
              Join server
            </a>
          )}
          {linked && !inGuild && (
            <Button variant="outline" onClick={recheck} disabled={busy !== null}>
              {busy === "check" ? "Checking…" : "I've joined"}
            </Button>
          )}
          {ready && (
            <a href={DISCORD_INVITE_URL} target="_blank" rel="noreferrer" className="glass-btn inline-flex min-h-[44px] items-center px-5 py-2.5 text-sm font-semibold">
              Open server
            </a>
          )}
        </div>
      </div>
    </Card>
  );
}
