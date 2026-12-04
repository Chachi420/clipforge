"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef } from "react";
import type { LucideIcon } from "lucide-react";
import { useLiquidLens } from "./LiquidLens";

type IconType = LucideIcon;

export type TabItem = { href: string; label: string; icon: IconType; exact?: boolean };
export type OrbItem =
  | { href: string; label: string; icon: IconType; onClick?: never }
  | { onClick: () => void; label: string; icon: IconType; href?: never };

function isActive(pathname: string, t: TabItem) {
  return t.exact ? pathname === t.href : pathname === t.href || pathname.startsWith(t.href + "/");
}

/**
 * Phone/tablet navigation in the style of iOS 26 Liquid Glass: a floating
 * pill of tabs with a glass lens that springs between them (tap, or press
 * and slide along the bar), plus a round glass button for the main
 * action. Hidden at lg+, where the sidebar takes over.
 */
export default function GlassTabBar({ tabs, orb, label }: { tabs: TabItem[]; orb?: OrbItem; label: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const active = tabs.findIndex((t) => isActive(pathname, t));
  const { handlers, hoverIndex, lensProps, activeLayerProps } = useLiquidLens(ref, active, {
    onDragSelect: (i) => router.push(tabs[i].href),
  });
  const tabBody = (t: TabItem, on: boolean) => {
    const Icon = t.icon;
    return (
      <>
        <Icon size={21} strokeWidth={on ? 2.3 : 1.9} aria-hidden />
        <span className={`mt-1 w-full truncate px-1 text-center text-[10px] leading-none ${on ? "font-bold" : "font-medium"}`}>
          {t.label}
        </span>
      </>
    );
  };
  const tabCls = "lg-item flex min-w-0 flex-1 flex-col items-center justify-center rounded-full";

  const OrbIcon = orb?.icon;
  const orbInner = orb && OrbIcon && (
    <>
      <OrbIcon size={21} strokeWidth={2} aria-hidden />
      <span className="mt-0.5 text-[10px] font-semibold leading-none">{orb.label}</span>
    </>
  );

  return (
    <nav
      aria-label={label}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex items-end gap-2.5 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden"
    >
      <div ref={ref} {...handlers} className="lg-bar pointer-events-auto h-16 min-w-0 flex-1 p-[3px]">
        {tabs.map((t, i) => (
          <Link
            key={t.href}
            href={t.href}
            data-lens-item
            data-preview={hoverIndex === i ? "" : undefined}
            aria-current={i === active ? "page" : undefined}
            className={tabCls}
          >
            {tabBody(t, i === active)}
          </Link>
        ))}
        {/* Seen through the lens: the same tabs, lit and magnified. */}
        <div {...activeLayerProps} className={`${activeLayerProps.className} flex p-[3px]`}>
          {tabs.map((t, i) => (
            <span key={t.href} className={tabCls}>
              {tabBody(t, i === active)}
            </span>
          ))}
        </div>
        <span {...lensProps} />
      </div>
      {orb &&
        (orb.href ? (
          <Link href={orb.href} className="lg-orb pointer-events-auto h-16 w-16" aria-label={orb.label}>
            {orbInner}
          </Link>
        ) : (
          <button type="button" onClick={orb.onClick} className="lg-orb pointer-events-auto h-16 w-16" aria-label={orb.label}>
            {orbInner}
          </button>
        ))}
    </nav>
  );
}
