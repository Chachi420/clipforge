"use client";
import ErrorPage from "./error";
import "./globals.css";

/** Catches a crash in the root layout itself, which app/error.tsx can't. */
export default function GlobalError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <ErrorPage {...props} />
      </body>
    </html>
  );
}
