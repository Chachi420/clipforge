"use client";

import { useId, useState } from "react";

/** Long writing, cut short until asked for. Never a scroll box inside the
 *  page: that hides text and traps the thumb. */
export default function ExpandableText({ text, more, lines }: { text: string; more: string; lines: 3 | 12 }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  // About 45 characters a line on a phone, so short text never gets a button that does nothing.
  const long = text.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 45)), 0) > lines;
  const clamp = lines === 3 ? "line-clamp-3" : "line-clamp-[12]";
  return (
    <>
      <p id={id} className={`whitespace-pre-wrap break-words ${long && !open ? clamp : ""}`}>{text}</p>
      {long && (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls={id}
          className="min-h-[44px] text-sm font-semibold text-ink underline underline-offset-4"
        >
          {open ? "Show less" : more}
        </button>
      )}
    </>
  );
}
