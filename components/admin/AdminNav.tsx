"use client";

import WarmLink from "@/components/WarmLink";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export type AdminNavItem = { href: string; label: string };

function isActive(pathname: string, href: string) {
  return href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(href + "/");
}

/**
 * Admin tabs: plain text links with an underline on the current section.
 * (The Liquid Glass lens was removed here: it ran a spring animation and an
 * SVG displacement backdrop filter on every hover for a tool used all day.)
 * Scrolls sideways on narrow screens; the active tab is scrolled into view.
 */
export default function AdminNav({ items }: { items: AdminNavItem[] }) {
  const pathname = usePathname();
  const ref = useRef<HTMLDivElement>(null);
  const active = items.findIndex((n) => isActive(pathname, n.href));

  useEffect(() => {
    const el = ref.current?.children[active] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [active]);

  return (
    // Edge fade hints that the tab row scrolls when it doesn't fit.
    <nav
      aria-label="Admin"
      className="min-w-0 flex-1 overflow-x-auto [mask-image:linear-gradient(90deg,transparent,#000_12px,#000_calc(100%-24px),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <div ref={ref} className="flex w-max items-center">
        {items.map((n, i) => (
          <WarmLink
            key={n.href}
            href={n.href}
            aria-current={i === active ? "page" : undefined}
            className={`shrink-0 border-b-2 px-3.5 py-3 text-sm font-medium transition-colors ${
              i === active
                ? "border-ink text-ink"
                : "border-transparent text-ink-soft hover:text-ink"
            }`}
          >
            {n.label}
          </WarmLink>
        ))}
      </div>
    </nav>
  );
}
