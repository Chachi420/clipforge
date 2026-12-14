"use client";

import WarmLink from "@/components/WarmLink";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useLiquidLens } from "@/components/glass/LiquidLens";

export type AdminNavItem = { href: string; label: string };

function isActive(pathname: string, href: string) {
  return href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(href + "/");
}

/**
 * Admin tabs inside the glass header pill, with the Liquid Glass lens on
 * the current section (and following hover). Scrolls sideways on narrow
 * screens; the active tab is scrolled into view on navigation.
 */
export default function AdminNav({ items }: { items: AdminNavItem[] }) {
  const pathname = usePathname();
  const ref = useRef<HTMLDivElement>(null);
  const active = items.findIndex((n) => isActive(pathname, n.href));
  const { handlers, hoverIndex, lensProps, activeLayerProps } = useLiquidLens(ref, active);

  useEffect(() => {
    const el = ref.current?.querySelectorAll<HTMLElement>("[data-lens-item]")[active];
    el?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [active]);

  return (
    // Edge fade hints that the tab row scrolls when it doesn't fit.
    <nav
      aria-label="Admin"
      className="-my-2 min-w-0 flex-1 overflow-x-auto py-2 [mask-image:linear-gradient(90deg,transparent,#000_12px,#000_calc(100%-24px),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <div ref={ref} {...handlers} className="relative flex w-max items-center">
        {items.map((n, i) => (
          <WarmLink
            key={n.href}
            href={n.href}
            data-lens-item
            data-preview={hoverIndex === i ? "" : undefined}
            aria-current={i === active ? "page" : undefined}
            className="lg-item shrink-0 rounded-full px-4 py-2.5 text-sm font-medium"
          >
            {n.label}
          </WarmLink>
        ))}
        {/* Seen through the lens: the same tabs, lit and magnified. */}
        <div {...activeLayerProps} className={`${activeLayerProps.className} flex items-center`}>
          {items.map((n) => (
            <span key={n.href} className="lg-item shrink-0 rounded-full px-4 py-2.5 text-sm font-medium">
              {n.label}
            </span>
          ))}
        </div>
        <span {...lensProps} />
      </div>
    </nav>
  );
}
