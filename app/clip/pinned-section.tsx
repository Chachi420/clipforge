import type { ReactNode } from "react";
import { Reveal } from "@/components/motion";

type PinnedSectionProps = {
  /** id of the h2, used by aria-labelledby */
  headingId: string;
  kicker: string;
  title: string;
  intro?: ReactNode;
  /** Extra content under the intro in the pinned column, e.g. a CTA */
  aside?: ReactNode;
  children: ReactNode;
};

/**
 * Heading column pins (CSS sticky) while the right column scrolls past it,
 * the same layout as the home page's "Three steps. No pitch decks.".
 * Stacks normally below md. Sticky breaks if an ancestor sets overflow,
 * so keep these sections out of overflow-hidden wrappers.
 */
export function PinnedSection({ headingId, kicker, title, intro, aside, children }: PinnedSectionProps) {
  return (
    <section aria-labelledby={headingId} className="mx-auto max-w-site px-6 py-12 md:py-20 lg:px-10">
      <div className="grid gap-10 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-16">
        <div className="md:sticky md:top-24 md:self-start">
          <Reveal as="p" className="micro-label">
            {kicker}
          </Reveal>
          <Reveal as="h2" delay={80} id={headingId} className="display mt-4 text-[clamp(2rem,5vw,3.5rem)]">
            {title}
          </Reveal>
          {intro && (
            <Reveal as="p" delay={140} className="mt-4 max-w-md leading-relaxed text-ink-soft">
              {intro}
            </Reveal>
          )}
          {aside && (
            <Reveal delay={200} className="mt-8">
              {aside}
            </Reveal>
          )}
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </section>
  );
}
