"use client";
import { useEffect, useState } from "react";

/** Shows why the last sign-in failed (?auth_error=, set by /auth/callback). Text only. */
export default function AuthErrorNote() {
  const [reason, setReason] = useState<string | null>(null);
  useEffect(() => {
    setReason(new URLSearchParams(window.location.search).get("auth_error")?.slice(0, 200) ?? null);
  }, []);
  if (!reason) return null;
  return (
    <p role="alert" className="mt-4 rounded-md border border-status-error/25 bg-status-error/10 px-3 py-2 text-left text-xs text-ink-soft">
      Sign-in failed: {reason}
    </p>
  );
}
