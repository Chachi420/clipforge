"use client";

import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { Check, Clock, RefreshCw, Wallet, type LucideIcon } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { requestPayout } from "@/lib/payout-actions";
import { call } from "@/lib/action-result";
import { formatMoney, formatMoneyExact } from "@/lib/format";
import { MIN_PAYOUT_USD, payoutStep } from "@/lib/payout-math";
import type { PayoutDestination } from "@/lib/clipper-money";

type Props = {
  /** What can be requested now; null when it couldn't be worked out. */
  available: number | null;
  /** Requested and not yet paid; null when it couldn't be read. */
  requested: number | null;
  destination: PayoutDestination;
};

const amountCls = "tnum text-3xl font-bold leading-tight tracking-tight text-ink sm:text-4xl";

/** A clipper's money in one panel: what they have, what is on its way, and
 *  the one thing to do next. */
export default function RequestPayoutCard({ available, requested, destination }: Props) {
  const reached = available !== null && available >= MIN_PAYOUT_USD;
  const pct = Math.min(100, ((available ?? 0) / MIN_PAYOUT_USD) * 100);
  return (
    <Card className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-5 p-4 sm:p-6 lg:grid-cols-[1.2fr_0.8fr_1.35fr] lg:items-center lg:gap-8">
      <div className="min-w-0">
        <p className="text-sm text-ink-soft">Available to request</p>
        <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2.5">
          <span className={amountCls}>{available === null ? "—" : formatMoneyExact(available)}</span>
          {available !== null && (
            <span className="text-sm text-ink-faint">
              {reached ? "ready to request" : `of ${formatMoneyExact(MIN_PAYOUT_USD)} minimum`}
            </span>
          )}
        </p>
        {available !== null && (
          <>
            <div
              role="progressbar"
              aria-label="Progress to the minimum payout"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(pct)}
              className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink/15"
            >
              <div className="h-full rounded-full bg-ink" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-2.5 text-sm text-ink-faint">
              {reached
                ? `You have passed the ${formatMoney(MIN_PAYOUT_USD)} minimum`
                : available > 0
                  ? `${formatMoneyExact(MIN_PAYOUT_USD - available)} to go`
                  : `Earn ${formatMoney(MIN_PAYOUT_USD)} to request a payout`}
            </p>
          </>
        )}
      </div>

      <div className="border-line/15 lg:border-l lg:pl-8">
        <p className="text-sm text-ink-soft">
          Requested<span className="hidden sm:inline">, not yet paid</span>
        </p>
        <p className={`${amountCls} mt-1.5`}>{requested === null ? "—" : formatMoneyExact(requested)}</p>
        <p className="mt-2.5 text-sm text-ink-faint">
          {requested === null ? "Not available right now" : requested > 0 ? "Paid within 24 hours" : "No open requests"}
        </p>
      </div>

      <div className="col-span-2 rounded-card border border-line/15 bg-ink/[0.05] p-4 sm:p-5 lg:col-span-1">
        <NextStep available={available} requested={requested} destination={destination} />
      </div>
    </Card>
  );
}

function Step({
  icon: Icon,
  tone,
  title,
  body,
  children,
}: {
  icon: LucideIcon;
  tone: string;
  title: string;
  body: string;
  children?: ReactNode;
}) {
  return (
    <>
      <div className="flex gap-3">
        <Icon size={20} aria-hidden className={`mt-0.5 shrink-0 ${tone}`} />
        <div className="min-w-0">
          <p className="font-semibold text-ink">{title}</p>
          <p className="mt-0.5 break-words text-sm text-ink-soft">{body}</p>
        </div>
      </div>
      {children && <div className="mt-4">{children}</div>}
    </>
  );
}

function NextStep({ available, requested, destination }: Props) {
  const step = payoutStep({
    available,
    requested,
    hasMethod: destination === "unknown" ? null : destination !== "none",
  });
  const to = typeof destination === "object" ? `To ${destination.label}, ${destination.masked}` : "";
  const change = (
    <Link
      href="/dashboard/payments"
      prefetch={false}
      className="inline-flex min-h-[44px] items-center px-2 text-sm font-medium text-ink-soft underline-offset-4 hover:text-ink hover:underline"
    >
      Change<span className="sr-only"> payout method</span>
    </Link>
  );

  switch (step) {
    case "waiting":
      return (
        <Step
          icon={Clock}
          tone="text-ink-soft"
          title="Payout on its way"
          body="Our team is checking your request. You can send another once this one is paid."
        />
      );
    case "unknown":
      return (
        <Step
          icon={RefreshCw}
          tone="text-ink-soft"
          title={available === null ? "Couldn't load your balance" : "Couldn't check your payout details"}
          body="Your money is safe. Refresh the page to try again."
        />
      );
    case "no-method":
      return (
        <Step
          icon={Wallet}
          tone="text-status-warning"
          title="No payout method added"
          body={
            available !== null && available >= MIN_PAYOUT_USD
              ? `Connect UPI, PayPal or a crypto wallet to withdraw your ${formatMoneyExact(available)}.`
              : "Connect UPI, PayPal or a crypto wallet to unlock withdrawals."
          }
        >
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/dashboard/payments?add=1"
              prefetch={false}
              className="glass-btn inline-flex min-h-[44px] min-w-max flex-1 items-center justify-center whitespace-nowrap px-3.5 sm:px-4 py-2.5 text-sm font-semibold"
            >
              Add payout method
            </Link>
            <DisabledRequest />
          </div>
        </Step>
      );
    case "below-minimum":
      return (
        <Step icon={Check} tone="text-status-success" title="Payout method saved" body={to}>
          <div className="flex items-center gap-2.5">
            <DisabledRequest />
            {change}
          </div>
        </Step>
      );
    case "ready":
      return (
        <Step icon={Check} tone="text-status-success" title="Ready to pay out" body={to}>
          <RequestNow amount={available ?? 0} change={change} />
        </Step>
      );
  }
}

function DisabledRequest() {
  return (
    <button
      type="button"
      disabled
      className="min-h-[44px] min-w-max flex-1 cursor-not-allowed whitespace-nowrap rounded-full bg-ink/[0.06] px-3.5 sm:px-4 py-2.5 text-sm font-semibold text-ink-faint"
    >
      Request payout
    </button>
  );
}

function RequestNow({ amount, change }: { amount: number; change: ReactNode }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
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
    <>
      <div className="flex items-center gap-2.5">
        <Button variant="primary" onClick={onRequest} disabled={pending} className="flex-1">
          {pending ? "Requesting…" : `Request ${formatMoneyExact(amount)}`}
        </Button>
        {change}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-status-error">
          {error}
        </p>
      )}
    </>
  );
}
