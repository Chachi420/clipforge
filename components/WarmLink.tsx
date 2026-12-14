"use client";

import { useCallback, useEffect, useRef, type ComponentProps } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

/** Long enough that sweeping the pointer across a menu doesn't load every page in it. */
const INTENT_MS = 50;

/**
 * Loads a whole page ahead of the click, so it opens without the loading
 * screen (which React keeps up for at least 300 ms once shown). How long it may
 * be reused is staleTimes in next.config.js; a server action that revalidates,
 * or router.refresh(), drops it. Does nothing in `next dev`.
 *
 * Never use it for a /brand link a clipper can see: rendering one gives the
 * account brand access (requireBrand).
 */
function useWarm(): (href: string) => void {
  const router = useRouter();
  return useCallback(
    (href) => {
      const { pathname, search } = window.location;
      if (href !== pathname + search) router.prefetch(href);
    },
    [router]
  );
}

/** Loads these pages as soon as a phone menu opens: one of them is the next tap.
 *  Keep the list short and constant, since each page is a server render. */
export function useWarmMenu(isOpen: boolean, hrefs: readonly string[]): void {
  const warm = useWarm();
  useEffect(() => {
    if (isOpen) hrefs.forEach(warm);
  }, [isOpen, hrefs, warm]);
}

// The three handlers are this component's own; TypeScript rejects a caller's.
type Props = Omit<ComponentProps<typeof Link>, "href" | "prefetch" | "onPointerEnter" | "onPointerLeave" | "onFocus"> & {
  href: string;
};

/**
 * A link to a signed-in page. Next's own prefetch is off (it would render every
 * linked page as soon as the link is visible); this one waits until the
 * pointer rests on the link, a finger touches it or the keyboard reaches it.
 */
export default function WarmLink({ href, ...rest }: Props) {
  const warm = useWarm();
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const cancel = () => clearTimeout(timer.current);
  useEffect(() => cancel, []);
  return (
    <Link
      {...rest}
      href={href}
      prefetch={false}
      onPointerEnter={(e) => {
        cancel();
        if (e.pointerType === "mouse") timer.current = setTimeout(() => warm(href), INTENT_MS);
        else warm(href);
      }}
      onPointerLeave={cancel}
      onFocus={(e) => {
        if (e.currentTarget.matches(":focus-visible")) warm(href);
      }}
    />
  );
}
