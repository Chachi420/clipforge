"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

/** Copies text, then says whether it worked for two seconds. */
export function useCopy() {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy(text: string) {
    try {
      // Missing altogether on a page that isn't served over https.
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    window.setTimeout(() => setState("idle"), 2000);
  }
  return { state, copy };
}

export default function CopyButton({ text, label }: { text: string; label: string }) {
  const { state, copy } = useCopy();
  return (
    <button
      type="button"
      onClick={() => copy(text)}
      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-line/15 px-3 text-sm font-semibold text-ink transition-colors hover:bg-ink/5 lg:min-h-[32px]"
    >
      {state === "copied" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
      <span aria-live="polite">{state === "copied" ? "Copied" : state === "failed" ? "Couldn’t copy" : label}</span>
    </button>
  );
}
