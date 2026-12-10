"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Button, Card, Stat } from "@/components/ui";
import { requestPayout } from "@/lib/payout-actions";
import { call } from "@/lib/action-result";
import { formatMoney } from "@/lib/format";
import { canRequestPayout } from "@/lib/payout-math";

export default function RequestPayoutCard({
  available,
  requested,
  minimum,
  hasMethod,
}: {
  /** Null when the amount could not be worked out. */
  available: number | null;
  /** Total already requested and not yet paid. */
  requested: number;
  minimum: number;
  hasMethod: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const blocked = !canRequestPayout({ available, requested, hasMethod });

  const onRequest = () =>
    startTransition(async () => {
      setError(null);
      try {
        await call(requestPayout());
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
      }
    });

  return (
    <Card className="p-5 sm:p-6">
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <Stat
          label="Available to request"
          value={available === null ? "—" : formatMoney(available)}
          sub={`Minimum ${formatMoney(minimum)}`}
        />
        <Stat label="Requested, not yet paid" value={formatMoney(requested)} sub="Paid within 24 hours" />
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button variant="primary" onClick={onRequest} disabled={blocked || pending}>
          {pending ? "Requesting…" : "Request payout"}
        </Button>
        {!hasMethod && (
          <Link href="/dashboard/payments" className="text-sm text-ink underline">
            Add a payout method first
          </Link>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-status-error">
          {error}
        </p>
      )}
      <p className="mt-3 text-xs text-ink-faint">
        Views are checked once a day. Our team reviews every request and sends the money within 24 hours.
      </p>
    </Card>
  );
}
