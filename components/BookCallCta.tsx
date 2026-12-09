import { CalendarDays } from "lucide-react";

/** Brand intro-call booking page (public Calendly link). */
export const BOOK_CALL_URL = "https://calendly.com/rohitacharya114/introductory-call-wondeed";

type BookCallCtaProps = {
  className?: string;
  label?: string;
  iconSize?: number;
};

/** "Book a call" link to the Calendly intro call, opened in a new tab. */
export function BookCallCta({
  className = "glass-btn min-h-[52px] px-7 py-4 text-base",
  label = "Book a call",
  iconSize = 18,
}: BookCallCtaProps) {
  return (
    <a
      href={BOOK_CALL_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-2 ${className}`}
    >
      <CalendarDays size={iconSize} aria-hidden />
      {label}
    </a>
  );
}
