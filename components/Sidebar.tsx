"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bot,
  ChevronDown,
  Clapperboard,
  CreditCard,
  Film,
  Ellipsis,
  Home,
  LogOut,
  MessageSquarePlus,
  Settings,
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
  { href: "/dashboard/feedback", label: "Feedback", icon: MessageSquarePlus },
];

// Rarely needed, so folded under "More" (with Sign out).
const MORE = [
  { href: "/dashboard/agents", label: "AI agents", icon: Bot },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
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
  "flex min-h-[44px] items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors";

function isActive(pathname: string, href: string) {
  if (href === "/dashboard") return pathname === href;
  // Accounts has no nav item of its own: it is reached from Clips.
  if (href === "/dashboard/clips" && pathname.startsWith("/dashboard/accounts")) return true;
  return pathname.startsWith(href);
}

function NavItem({
  href,
  label,
  icon: Icon,
  pathname,
  onNavigate,
  tag,
}: (typeof NAV)[number] & { pathname: string; onNavigate?: () => void; tag?: string }) {
  const active = isActive(pathname, href);
  return (
    <li data-tour={href === "/dashboard/clips" ? "clips" : undefined}>
      <Link
        href={href}
        prefetch={PREFETCHED.has(href) ? undefined : false}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={`${itemCls} ${active ? "bg-ink/[0.07] text-ink" : "text-ink-soft hover:bg-ink/5 hover:text-ink"}`}
      >
        <Icon size={18} aria-hidden />
        {label}
        {tag && (
          <span className="ml-auto rounded-full bg-status-warning/15 px-2.5 py-0.5 text-xs font-semibold text-status-warning">
            {tag}
          </span>
        )}
      </Link>
    </li>
  );
}

/**
 * The dashboard nav content. Rendered by DashboardChrome inside the desktop
 * aside and the mobile drawer — never used directly as a floating element.
 */
export function SidebarNav({
  profile,
  needsPayoutMethod = false,
  onNavigate,
}: {
  profile: SidebarProfile;
  needsPayoutMethod?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const initial = (profile.displayName || "C").slice(0, 1).toUpperCase();
  // Fall back to the initial if the provider's avatar URL is missing or broken.
  // Remember which URL failed, so a new avatar URL gets a fresh try.
  const avatarSrc = safeHref(profile.avatarUrl);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showAvatar = avatarSrc !== undefined && avatarSrc !== failedSrc;
  // Opens on arriving at a page that lives inside it, so the current page is visible.
  const inMore = MORE.some((m) => isActive(pathname, m.href));
  const [moreOpen, setMoreOpen] = useState(inMore);
  useEffect(() => {
    if (inMore) setMoreOpen(true);
  }, [inMore]);
  const moreId = useId();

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
      <nav aria-label="Dashboard" className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
        <ul className="space-y-0.5">
          {NAV.map((item) => (
            <NavItem
              key={item.href}
              {...item}
              pathname={pathname}
              onNavigate={onNavigate}
              tag={needsPayoutMethod && item.href === "/dashboard/payments" ? "Set up" : undefined}
            />
          ))}
        </ul>
      </nav>

      <div className="border-t border-line/10 px-2 py-3">
        {/* Opens upwards, so "More" stays under the pointer: opening downwards put
            "Sign out" there and a double click signed people out. */}
        <ul id={moreId} hidden={!moreOpen} className="mb-0.5 space-y-0.5">
          {MORE.map((item) => (
            <NavItem key={item.href} {...item} pathname={pathname} onNavigate={onNavigate} />
          ))}
          <li>
            <form action={signOutAction}>
              <button type="submit" className={`${itemCls} w-full text-ink-soft hover:bg-ink/5 hover:text-ink`}>
                <LogOut size={18} aria-hidden />
                Sign out
              </button>
            </form>
          </li>
        </ul>
        <button
          type="button"
          onClick={() => setMoreOpen((o) => !o)}
          aria-expanded={moreOpen}
          aria-controls={moreId}
          className={`${itemCls} w-full text-ink-soft hover:bg-ink/5 hover:text-ink`}
        >
          <Ellipsis size={18} aria-hidden />
          More
          <ChevronDown
            size={16}
            aria-hidden
            className={`ml-auto transition-transform duration-200 motion-reduce:transition-none ${moreOpen ? "" : "rotate-180"}`}
          />
        </button>
      </div>
    </div>
  );
}
