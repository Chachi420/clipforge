"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AtSign,
  Bot,
  Clapperboard,
  CreditCard,
  Film,
  Home,
  LogOut,
  MessageSquarePlus,
  Settings,
  Users,
} from "lucide-react";
import { signOutAction } from "@/lib/actions";
import { safeHref } from "@/lib/safe-url";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: Home },
  { href: "/dashboard/campaigns", label: "Campaigns", icon: Clapperboard },
  { href: "/dashboard/clips", label: "Clips", icon: Film },
  { href: "/dashboard/payments", label: "Payments", icon: CreditCard },
  // Hidden for now; the /dashboard/teams page still exists.
  // { href: "/dashboard/teams", label: "Teams", icon: Users },
  { href: "/dashboard/accounts", label: "Accounts", icon: AtSign },
  { href: "/dashboard/agents", label: "AI agents", icon: Bot },
  { href: "/dashboard/feedback", label: "Feedback", icon: MessageSquarePlus },
];

// Next prefetches every <Link> in the viewport, and each prefetch is a
// server render (layout auth + profile queries). With 9 nav links that is a
// burst of requests on every page load and again when the 60s cache expires.
// Only the hrefs in this set keep Next's default (auto) prefetch; every other
// nav link fetches on click.
// TODO(human): pick the nav targets worth prefetching.
const PREFETCHED = new Set<string>([]);

export type SidebarProfile = {
  displayName: string;
  avatarUrl?: string | null;
};

const itemCls =
  "relative flex min-h-[44px] items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors";

function isActive(pathname: string, href: string) {
  return href === "/dashboard" ? pathname === href : pathname.startsWith(href);
}

/**
 * The dashboard nav content. Rendered by DashboardChrome inside the desktop
 * aside and the mobile drawer — never used directly as a floating element.
 */
export function SidebarNav({
  profile,
  onNavigate,
}: {
  profile: SidebarProfile;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const initial = (profile.displayName || "C").slice(0, 1).toUpperCase();
  // Fall back to the initial if the provider's avatar URL is missing or broken.
  // Remember which URL failed, so a new avatar URL gets a fresh try.
  const avatarSrc = safeHref(profile.avatarUrl);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showAvatar = avatarSrc !== undefined && avatarSrc !== failedSrc;

  return (
    <div className="flex h-full flex-col">
      {/* Profile block — top, links to settings */}
      <Link
        href="/dashboard/settings"
        prefetch={false}
        onClick={onNavigate}
        className="flex min-h-[44px] items-center gap-3 px-4 py-4"
      >
        {showAvatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={avatarSrc}
            alt=""
            width={36}
            height={36}
            referrerPolicy="no-referrer"
            onError={() => setFailedSrc(avatarSrc ?? null)}
            className="h-9 w-9 shrink-0 rounded-full object-cover"
          />
        ) : (
          <span
            aria-hidden
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-semibold text-paper"
          >
            {initial}
          </span>
        )}
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-ink">
            {profile.displayName}
          </span>
          <span className="block text-xs text-ink-faint">Clipper account</span>
        </span>
      </Link>

      <div className="mx-4 border-t border-line/10" aria-hidden />

      {/* Primary nav */}
      <nav aria-label="Dashboard" className="flex-1 px-2 py-3">
        <ul className="space-y-0.5">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  prefetch={PREFETCHED.has(href) ? undefined : false}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={`${itemCls} ${
                    active ? "text-ink" : "text-ink-soft hover:bg-ink/5 hover:text-ink"
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden
                      className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full bg-ink"
                    />
                  )}
                  <Icon size={18} aria-hidden />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Bottom: settings + sign out */}
      <div className="border-t border-line/10 px-2 py-3">
        <ul className="space-y-0.5">
          <li>
            <Link
              href="/dashboard/settings"
              prefetch={false}
              onClick={onNavigate}
              aria-current={pathname === "/dashboard/settings" ? "page" : undefined}
              className={`${itemCls} ${
                pathname === "/dashboard/settings"
                  ? "text-ink"
                  : "text-ink-soft hover:bg-ink/5 hover:text-ink"
              }`}
            >
              {pathname === "/dashboard/settings" && (
                <span
                  aria-hidden
                  className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full bg-ink"
                />
              )}
              <Settings size={18} aria-hidden />
              Settings
            </Link>
          </li>
          <li>
            <form action={signOutAction}>
              <button
                type="submit"
                className={`${itemCls} w-full text-ink-soft hover:bg-ink/5 hover:text-ink`}
              >
                <LogOut size={18} aria-hidden />
                Sign out
              </button>
            </form>
          </li>
        </ul>
      </div>
    </div>
  );
}
