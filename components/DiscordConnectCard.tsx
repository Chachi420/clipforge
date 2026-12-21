"use client";
import { useState } from "react";
import { Badge, Button, Card } from "@/components/ui";
import { DiscordLogo } from "@/components/DiscordLogo";
import { useDiscordLink } from "@/components/useDiscordLink";
import { discordGo } from "@/lib/discord-invite";
import { explainDiscordLinkError } from "@/lib/auth-callback-error";

/**
 * Discord link status + actions. Clippers must link Discord and be in the
 * Wondeed server before they can post clips.
 */
export default function DiscordConnectCard({
  linked,
  inGuild,
  username,
  linkError = null,
}: {
  linked: boolean;
  inGuild: boolean;
  username: string | null;
  /** Why the last Link Discord failed, shown until the next action. */
  linkError?: string | null;
}) {
  const { busy, message, link, recheck } = useDiscordLink();
  // Why the last Link Discord failed, until the next try.
  const [failure, setFailure] = useState(linkError ? explainDiscordLinkError(linkError) : null);

  function retryLink() {
    setFailure(null);
    void link();
  }

  const ready = linked && inGuild;

  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 font-bold text-ink">
            <DiscordLogo /> Discord
            {ready ? <Badge tone="success">Ready to post</Badge> : <Badge tone="warning">Required to post</Badge>}
          </h3>
          <p className="mt-1 text-sm text-ink-soft">
            {!linked
              ? "Link your Discord and join the Wondeed server before posting clips. Campaigns, submissions, payouts and support all work from the server too."
              : !inGuild
                ? `Linked as ${username ?? "your Discord account"}. Join the Wondeed server to start posting.`
                : `Linked as ${username ?? "your Discord account"} and in the Wondeed server. Use /submit, /clips and /earnings there.`}
          </p>
          {failure && (
            <p role="alert" className="mt-3 rounded-md border border-status-error/30 bg-status-error/10 px-3 py-2 text-sm text-ink">
              {failure}
            </p>
          )}
          {message && <p role="status" className="mt-2 text-sm text-ink-faint">{message}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {!linked && (
            <Button variant="primary" onClick={retryLink} disabled={busy !== null}>
              {busy === "link" ? "Redirecting…" : "Link Discord"}
            </Button>
          )}
          {linked && !inGuild && (
            <a href={discordGo("connect-card")} target="_blank" rel="noreferrer" className="glass-btn-primary inline-flex min-h-[44px] items-center px-5 py-2.5 text-sm font-semibold">
              Join server
            </a>
          )}
          {linked && !inGuild && (
            <Button variant="outline" onClick={recheck} disabled={busy !== null}>
              {busy === "check" ? "Checking…" : "I've joined"}
            </Button>
          )}
          {ready && (
            <a href={discordGo("connect-card")} target="_blank" rel="noreferrer" className="glass-btn inline-flex min-h-[44px] items-center px-5 py-2.5 text-sm font-semibold">
              Open server
            </a>
          )}
        </div>
      </div>
    </Card>
  );
}
