"use client";
import { useEffect, useRef, useState } from "react";
import { Button, Card } from "@/components/ui";
import { DiscordLogo } from "@/components/DiscordLogo";
import { useDiscordLink } from "@/components/useDiscordLink";
import { explainDiscordLinkError } from "@/lib/auth-callback-error";
import { connectPath } from "@/lib/discord/connect-gate";
import { skipConnect } from "./actions";

type Props = {
  next: string;
  /** Came from the bot's Start clipping button: go to Discord without a tap. */
  autoStart: boolean;
  linkError: string | null;
};

export default function ConnectDiscord({ next, autoStart, linkError }: Props) {
  const { busy, message, link } = useDiscordLink(connectPath({ next }));
  const [failure, setFailure] = useState(linkError ? explainDiscordLinkError(linkError) : null);
  const started = useRef(false);

  useEffect(() => {
    if (!autoStart || linkError || started.current) return;
    started.current = true;
    // Or pressing Back from Discord would send them straight to Discord again.
    // null, not history.state: that already holds Next's __NA flag, and Next
    // skips its router update for flagged calls, leaving the router on the old
    // URL. Next's history patch is in place by now because app/dashboard/
    // loading.tsx makes this page hydrate after the app router.
    window.history.replaceState(null, "", connectPath({ next }));
    void link();
  }, [autoStart, linkError, link, next]);

  function connect() {
    setFailure(null);
    void link();
  }

  return (
    <div className="flex justify-center px-4 py-10 sm:py-20">
      <Card className="w-full max-w-md p-8 text-center">
        <p className="micro-label">One last step</p>
        <h1 className="display mt-3 text-2xl">Connect your Discord</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          You need it to post clips and get paid. It takes one tap and adds you
          to the Wondeed server, where new campaigns drop first.
        </p>
        <Button variant="primary" onClick={connect} disabled={busy !== null} className="mt-8 inline-flex w-full items-center justify-center gap-2 py-3">
          <DiscordLogo /> {busy === "link" ? "Opening Discord…" : "Connect Discord"}
        </Button>
        {failure && (
          <p role="alert" className="mt-3 rounded-md border border-status-error/30 bg-status-error/10 px-3 py-2 text-left text-sm text-ink">
            {failure}
          </p>
        )}
        {message && <p role="alert" className="mt-3 text-sm text-status-error">{message}</p>}
        <form action={skipConnect} className="mt-2">
          <input type="hidden" name="next" value={next} />
          <Button type="submit" variant="quiet" className="w-full">
            Skip for now
          </Button>
        </form>
      </Card>
    </div>
  );
}
