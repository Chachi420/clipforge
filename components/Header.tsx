"use client";

import { useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Bell, Menu } from "lucide-react";
import ThemeToggle from "./ThemeToggle";
import WarmLink from "./WarmLink";
import { DiscordLogo } from "./DiscordLogo";
import { useDashboardMenu } from "./DashboardChrome";
import { useDiscordLink, type DiscordState } from "./useDiscordLink";
import { DISCORD_INVITE_URL } from "@/lib/discord-invite";

const orbCls =
  "relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line/15 text-ink transition-colors hover:bg-ink/5";

/**
 * Page header: title and subtitle, then Link Discord (until it's done), the
 * page's own action, the notifications bell and the theme toggle.
 *
 * Below lg the title row sticks, so the menu button stays in reach, and the
 * buttons get their own row under it: sharing one row squeezed the title to a
 * letter. From lg both rows dissolve (lg:contents) into a single line. The
 * action is one element placed by CSS, so its state is never doubled.
 */
export default function Header({
  title,
  subtitle,
  action,
  pinned = false,
}: {
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  /** For long pages: the bar stays at the top on computers too, and the action
   *  shows there only, because the page pins its own copy to the bottom on phones. */
  pinned?: boolean;
}) {
  const { openMenu, menuButtonRef, discord } = useDashboardMenu();
  const pathname = usePathname();
  // Settings has the full Discord card.
  const needsDiscord = !(discord.linked && discord.inGuild) && !pathname.startsWith("/dashboard/settings");

  return (
    <header
      className={`contents lg:flex lg:flex-wrap lg:items-center lg:gap-3 lg:px-8 ${
        pinned ? "lg:sticky lg:top-0 lg:z-30 lg:border-b lg:border-line/10 lg:bg-paper/90 lg:py-4 lg:backdrop-blur-md" : "lg:pt-7"
      }`}
    >
      <div className="sticky top-0 z-30 flex items-center gap-2 border-b border-line/10 bg-paper/90 px-4 py-2.5 backdrop-blur-md sm:px-8 lg:contents">
        <button
          ref={(el) => {
            menuButtonRef.current = el;
          }}
          onClick={openMenu}
          aria-label="Open menu"
          className={`${orbCls} lg:hidden`}
        >
          <Menu size={20} aria-hidden />
        </button>

        <div className="min-w-0 flex-1 pl-1 lg:order-1 lg:pl-0">
          <h1 className="display line-clamp-2 text-xl leading-tight text-ink lg:text-3xl">{title}</h1>
          {subtitle && <div className="line-clamp-2 text-sm text-ink-faint lg:mt-1">{subtitle}</div>}
        </div>

        <div className="flex shrink-0 gap-2 lg:order-3 lg:gap-3">
          <NotificationBell />
          <ThemeToggle className="!bg-transparent md:!h-11 md:!w-11" />
        </div>
      </div>

      {(needsDiscord || action) && (
        <div
          data-tour="upload"
          className={`${pinned && !needsDiscord ? "hidden lg:flex" : "flex"} flex-wrap items-start gap-3 px-4 pt-4 sm:px-8 lg:order-2 lg:flex-nowrap lg:justify-end lg:p-0 [&>*]:flex-1 [&>*]:whitespace-nowrap sm:[&>*]:flex-none`}
        >
          {needsDiscord && <DiscordButton {...discord} />}
          {pinned ? <div className="hidden gap-3 lg:flex">{action}</div> : action}
        </div>
      )}
    </header>
  );
}

const discordCls =
  "inline-flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[#5865f2] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#4752c4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-60";

/** Link Discord, or Join server for someone linked who isn't in it yet. */
function DiscordButton({ linked }: DiscordState) {
  const { busy, message, link, recheck } = useDiscordLink();
  // After opening the invite the same button checks that they got in.
  const [invited, setInvited] = useState(false);

  return (
    <div className="lg:max-w-xs">
      {!linked ? (
        <button type="button" onClick={link} disabled={busy !== null} className={discordCls}>
          <DiscordLogo /> {busy === "link" ? "Opening Discord…" : "Link Discord"}
        </button>
      ) : !invited ? (
        <a href={DISCORD_INVITE_URL} target="_blank" rel="noreferrer" onClick={() => setInvited(true)} className={discordCls}>
          <DiscordLogo /> Join server
        </a>
      ) : (
        <button type="button" onClick={recheck} disabled={busy !== null} className={discordCls}>
          <DiscordLogo /> {busy === "check" ? "Checking…" : "I've joined"}
        </button>
      )}
      {message && (
        <p role="alert" className="mt-2 whitespace-normal text-sm text-ink-soft">
          {message}
        </p>
      )}
    </div>
  );
}

/** Bell linking to the notifications inbox, with an unread-count badge. */
function NotificationBell() {
  const { unread } = useDashboardMenu();
  return (
    <WarmLink
      href="/dashboard/notifications"
      aria-label={unread ? `${unread} unread notification${unread === 1 ? "" : "s"}` : "Notifications"}
      className={orbCls}
    >
      <Bell size={18} aria-hidden />
      {unread !== null && unread > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-ink px-1 text-xs font-bold leading-none text-paper sm:text-[10px]">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </WarmLink>
  );
}
