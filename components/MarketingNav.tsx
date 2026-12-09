"use client";

import Link from "next/link";
import { DiscordLogo } from "@/components/DiscordLogo";
import { DISCORD_INVITE_URL } from "@/lib/discord-invite";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import { useLiquidLens } from "@/components/glass/LiquidLens";
import ThemeToggle from "@/components/ThemeToggle";
import MobileMenu from "@/components/MobileMenu";

const LINKS = [
  { href: "/clip", label: "Clippers" },
  { href: "/brands", label: "Brands" },
  { href: "/blog", label: "Blog" },
  { href: "/docs", label: "Docs" },
];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}

function NavLinks({ pathname }: { pathname: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const active = LINKS.findIndex((l) => isActive(pathname, l.href));
  const { handlers, hoverIndex, lensProps, activeLayerProps } = useLiquidLens(ref, active);
  // No active link (home, pricing…): the lens only appears on hover.
  const showLens = active >= 0 || hoverIndex !== null;
  const hide = showLens ? {} : { opacity: 0 };
  return (
    <div ref={ref} {...handlers} className="relative hidden items-center gap-2 lg:flex">
      {/* Seen through the lens: the same links, lit and magnified. Same gap as the real links so they line up. */}
      <div {...activeLayerProps} className={`${activeLayerProps.className} flex items-center gap-2`} style={{ ...activeLayerProps.style, ...hide }}>
        {LINKS.map((l) => (
          <span key={l.href} className="lg-item micro-label rounded-full px-5 py-3">
            {l.label}
          </span>
        ))}
      </div>
      {LINKS.map((l, i) => {
        const on = i === active;
        return (
          <Link
            key={l.href}
            href={l.href}
            data-lens-item
            data-preview={hoverIndex === i ? "" : undefined}
            aria-current={on ? "page" : undefined}
            className="lg-item micro-label rounded-full px-5 py-3"
          >
            {l.label}
          </Link>
        );
      })}
      <span {...lensProps} style={{ ...lensProps.style, ...hide }} />
    </div>
  );
}

/**
 * Marketing site chrome (brief §9.1/9.2).
 * Context-aware CTA: "Start clipping" → /login by default,
 * "Start a campaign" → /brand/request on /brands* routes.
 * Explicit props always win (used by pages that need a fixed CTA).
 */
export default function MarketingNav({
  ctaHref,
  ctaLabel,
  signInHref = "/login",
  signInLabel = "Sign in",
  bookCallHref,
}: {
  ctaHref?: string;
  ctaLabel?: string;
  signInHref?: string;
  signInLabel?: string;
  /** When set, a "Book a call" link (new tab) replaces the sign-in link. */
  bookCallHref?: string;
}) {
  const pathname = usePathname();
  const onBrands = pathname.startsWith("/brands");
  const effCtaHref = ctaHref ?? (onBrands ? "/brand/request" : "/login");
  const effCtaLabel = ctaLabel ?? (onBrands ? "Start a campaign" : "Start clipping");

  return (
    // Floating Liquid Glass pill: page content scrolls underneath it.
    <nav aria-label="Primary" className="pointer-events-none sticky top-0 z-40 px-3 pt-3 sm:px-5">
      <div className="lg-bar pointer-events-auto mx-auto flex max-w-site items-center justify-between py-1.5 pl-5 pr-1.5 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:pl-6">
        <Link
          href="/"
          className="justify-self-start font-display text-lg font-bold tracking-tight text-ink"
          aria-label="Wondeed home"
        >
          WONDEED
        </Link>

        {/* Desktop links — fixed order per brief §9.1 — with the glass lens */}
        <NavLinks pathname={pathname} />

        {/* justify-self-end + equal 1fr columns: the centre links never shift between pages */}
        <div className="flex items-center justify-self-end gap-2 lg:gap-3">
          <ThemeToggle />
          {!bookCallHref && (
            <a
              href={DISCORD_INVITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Join the Wondeed Discord"
              title="Join our Discord"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-ink/[0.07] hover:text-ink dark:hover:bg-white/10"
            >
              <DiscordLogo size={20} />
            </a>
          )}
          {!bookCallHref && (
            <Link
              href={signInHref}
              className="hidden rounded-full px-3.5 py-2 text-sm font-semibold text-ink-soft transition-colors hover:bg-ink/[0.07] hover:text-ink dark:hover:bg-white/10 lg:block"
            >
              {signInLabel}
            </Link>
          )}
          {bookCallHref ? (
            <a
              href={bookCallHref}
              target="_blank"
              rel="noopener noreferrer"
              className="glass-btn-primary hidden min-h-[44px] whitespace-nowrap px-4 py-2 text-sm min-[500px]:inline-flex sm:px-5 sm:py-2.5"
            >
              Book a call
            </a>
          ) : (
            <Link
              href={effCtaHref}
              className="glass-btn-primary hidden min-h-[44px] whitespace-nowrap px-4 py-2 text-sm min-[500px]:inline-flex sm:px-5 sm:py-2.5"
            >
              {effCtaLabel}
            </Link>
          )}
          <MobileMenu
            signInHref={signInHref}
            signInLabel={signInLabel}
            bookCallHref={bookCallHref}
            ctaHref={effCtaHref}
            ctaLabel={effCtaLabel}
          />
        </div>
      </div>
    </nav>
  );
}
