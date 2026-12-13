"use client";
import { useEffect } from "react";
import { reportPageError } from "@/lib/page-error-action";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportPageError(error.message, window.location.pathname, error.digest).catch(() => {
      /* offline or an old tab: nothing more we can do from here */
    });
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-paper px-6 text-center text-ink">
      <div className="micro-label mb-4">Something broke</div>
      <h1 className="display text-4xl md:text-5xl">That wasn&apos;t supposed to happen.</h1>
      <p className="mt-4 max-w-md text-ink-soft">
        Something went wrong on our end. Your clips and earnings are safe — this is
        just a hiccup loading the page.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <button
          onClick={() => reset()}
          className="glass-btn-primary px-6 py-3 text-sm"
        >
          Try again
        </button>
        <a
          href="/"
          className="glass-btn px-6 py-3 text-sm"
        >
          Back home
        </a>
      </div>
    </div>
  );
}
