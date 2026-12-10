"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, Menu } from "lucide-react";
import ThemeToggle from "./ThemeToggle";
import { useDashboardMenu } from "./DashboardChrome";
import { getUnreadNotificationCount } from "@/app/dashboard/notifications/actions";

/**
 * Sticky page header: hamburger (mobile), page H1 + subtitle, then the
 * page-primary action slot, the notifications bell, and the theme toggle.
 */
export default function Header({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  const { openMenu, menuButtonRef } = useDashboardMenu();

  return (
    // Floating Liquid Glass bar (same material as the admin and marketing
    // navs) instead of a solid paper strip, so it sits in the theme rather
    // than reading as a separate black/white banner.
    <header className="pointer-events-none sticky top-0 z-30 px-3 pt-3 sm:px-5">
      {/* Phones: title row (menu · title · bell · theme) and the page action
          on its own full-width row underneath — sharing one row squeezed the
          title to a letter ("A.") and the button overlapped the subtitle.
          sm+: a single row, action next to the bell. One action element,
          reordered with CSS, so dialogs/state inside it are never doubled. */}
      <div className="lg-bar pointer-events-auto flex min-h-[60px] flex-wrap items-center gap-x-2 gap-y-2 rounded-[1.75rem] px-3 py-2 sm:flex-nowrap sm:gap-3 sm:rounded-full sm:py-1.5 sm:pl-6 sm:pr-2">
        <button
          ref={(el) => {
            menuButtonRef.current = el;
          }}
          onClick={openMenu}
          aria-label="Open menu"
          className="-ml-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-ink/5 lg:hidden"
        >
          <Menu size={20} aria-hidden />
        </button>

        <div className="min-w-0 flex-1">
          <h1 className="display truncate text-xl text-ink">{title}</h1>
          {subtitle && (
            <p className="line-clamp-2 text-sm text-ink-faint sm:truncate">{subtitle}</p>
          )}
        </div>

        {action && (
          <div className="order-last w-full pb-1 sm:order-none sm:w-auto sm:shrink-0 sm:pb-0 [&>*]:w-full sm:[&>*]:w-auto">
            {action}
          </div>
        )}

        <NotificationBell />

        <ThemeToggle />
      </div>
    </header>
  );
}

/** Bell linking to the notifications inbox, with an unread-count badge. */
function NotificationBell() {
  const [unread, setUnread] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    getUnreadNotificationCount()
      .then((n) => {
        if (!cancelled) setUnread(n);
      })
      .catch(() => {
        if (!cancelled) setUnread(0);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Link
      href="/dashboard/notifications"
      aria-label={unread ? `${unread} unread notifications` : "Notifications"}
      className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink transition-colors hover:bg-ink/5"
    >
      <Bell size={18} aria-hidden />
      {unread != null && unread > 0 && (
        <span className="absolute right-1 top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-ink px-1 text-xs sm:text-[10px] font-bold leading-none text-paper">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
