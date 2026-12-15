"use client";

import { useState, useTransition, type ReactNode } from "react";
import LocalTime from "@/components/LocalTime";
import WarmLink from "@/components/WarmLink";
import { Check, Clock, RefreshCw, Wallet, type LucideIcon } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { requestPayout } from "@/lib/payout-actions";
import { call } from "@/lib/action-result";
import { formatMoney, formatMoneyExact } from "@/lib/format";
import { MIN_PAYOUT_USD, PAYOUT_WITHIN_HOURS, payoutStep } from "@/lib/payout-math";
import type { OpenPayout } from "@/lib/payout-history";
import type { PayoutDestination } from "@/lib/clipper-money";

type Props = {
  /** What can be requested now; null when it couldn't be worked out. */
  available: number | null;
  /** Requested and not yet paid; null when it couldn't be read. */
  requested: number | null;
  open: OpenPayout | null;
  destination: PayoutDestination;
  /** On the Payments page itself: the methods are right below. */
  onPayments?: boolean;
};

/** Opens the Add dialog on the Payments page (PayoutMethods reads it). It lives
 *  in the URL so the dashboard can link to it and Back closes it; pushState
 *  keeps that from reloading the page. */
export function openAddPayoutMethod() {
  window.history.pushState(null, "", `${window.location.pathname}?add=1`);
}

const amountCls = "tnum text-2xl font-bold leading-tight tracking-tight text-ink sm:text-3xl";

/** Holds the box's place while the balance is worked out. */
export function PayoutCardLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Working out your balance"
      className="h-[19rem] animate-pulse rounded-card bg-ink/5 motion-reduce:animate-none sm:h-[17rem] lg:h-[12.4rem]"
    />
  );
}

/** A clipper's money in one panel: what they have, what is on its way, and
 *  the one thing to do next. */
export default function RequestPayoutCard(props: Props) {
  const { available, requested, open } = props;
  const short = available !== null && available < MIN_PAYOUT_USD && requested === 0;
  return (
    <Card className="grid gap-x-6 gap-y-4 p-4 sm:grid-cols-[1fr_auto] sm:p-5 lg:grid-cols-[1.2fr_0.8fr_1.35fr] lg:items-center lg:gap-7">
      <div className="min-w-0">
        <p className="text-sm text-ink-soft">Available to request</p>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2.5">
          <span className={amountCls}>{available === null ? "—" : formatMoneyExact(available)}</span>
          {short && <span className="text-sm text-ink-faint">of {formatMoneyExact(MIN_PAYOUT_USD)} minimum</span>}
        </p>
        {short && <Progress pct={(available / MIN_PAYOUT_USD) * 100} />}
        {available !== null && requested !== null && <p className="mt-2 text-sm text-ink-faint">{balanceNote(available, Boolean(open))}</p>}
      </div>

      {/* A phone has no room to say that nothing is waiting. */}
      <div className={`border-line/15 lg:border-l lg:pl-8 ${requested === 0 ? "hidden sm:block" : ""}`}>
        <p className="text-sm text-ink-soft">Requested, not yet paid</p>
        <p className={`${amountCls} mt-1`}>{requested === null ? "—" : formatMoneyExact(requested)}</p>
        <p className="mt-2 text-sm text-ink-faint">
          {requested === null
            ? "Not available right now"
            : open
              ? `${open.count} open request${open.count === 1 ? "" : "s"}`
              : "No open requests"}
        </p>
      </div>

      <div className="rounded-card border border-line/15 bg-ink/[0.05] p-4 sm:col-span-2 lg:col-span-1">
        <NextStep {...props} />
      </div>
    </Card>
  );
}

function balanceNote(available: number, isWaiting: boolean): string {
  if (isWaiting) return available > 0 ? "You can request again once this one is paid" : "New earnings will show here";
  if (available >= MIN_PAYOUT_USD) return "Views are checked about once a day";
  if (available > 0) return `${formatMoneyExact(MIN_PAYOUT_USD - available)} to go. Your balance stays until you reach ${formatMoney(MIN_PAYOUT_USD)}.`;
  return `Earn ${formatMoney(MIN_PAYOUT_USD)} to request a payout`;
}

function Progress({ pct }: { pct: number }) {
  return (
    <div
      role="progressbar"
      aria-label="Progress to the minimum payout"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-ink/15"
    >
      <div className="h-full rounded-full bg-ink" style={{ width: `${pct}%` }} />
    </div>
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
  body: ReactNode;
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
      {children && <div className="mt-3">{children}</div>}
    </>
  );
}

const linkButton = "inline-flex min-h-[44px] min-w-max flex-1 items-center justify-center whitespace-nowrap px-3.5 py-2.5 text-sm font-semibold sm:px-4";

function NextStep({ available, requested, open, destination, onPayments }: Props) {
  const step = payoutStep({
    available,
    requested,
    hasMethod: destination === "unknown" ? null : destination !== "none",
  });
  const to = typeof destination === "object" ? `To ${destination.label}, ${destination.address}` : "";
  const change = !onPayments && (
    <WarmLink
      href="/dashboard/payments"
      className="inline-flex min-h-[44px] items-center px-2 text-sm font-medium text-ink-soft underline-offset-4 hover:text-ink hover:underline"
    >
      Change<span className="sr-only"> payout method</span>
    </WarmLink>
  );

  switch (step) {
    case "waiting":
      return <Waiting open={open} strong={onPayments} />;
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
              ? `Add your UPI ID, PayPal or crypto wallet so we know where to send your ${formatMoneyExact(available)}.`
              : "Add your UPI ID, PayPal or crypto wallet so we know where to send your money."
          }
        >
          <div className="flex flex-wrap gap-2.5">
            {onPayments ? (
              <Button onClick={openAddPayoutMethod} className="min-w-max flex-1">
                Add payout method
              </Button>
            ) : (
              <WarmLink href="/dashboard/payments?add=1" className={`glass-btn ${linkButton}`}>
                Add payout method
              </WarmLink>
            )}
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
          <RequestNow amount={available ?? 0} methodId={typeof destination === "object" ? destination.id : undefined} change={change} />
        </Step>
      );
  }
}

function Waiting({ open, strong }: { open: OpenPayout | null; strong?: boolean }) {
  if (open?.late) {
    return (
      <Step
        icon={Clock}
        tone="text-status-warning"
        title={`This is taking longer than ${PAYOUT_WITHIN_HOURS} hours`}
        body="Your request is still open. You don't need to request again."
      >
        <div className="flex">
          <WarmLink href="/dashboard/support" className={`${strong ? "glass-btn-primary" : "glass-btn"} ${linkButton}`}>
            Contact support
          </WarmLink>
        </div>
      </Step>
    );
  }
  return (
    <Step
      icon={Clock}
      tone="text-ink-soft"
      title="Request received"
      body={
        open && (
          <>
            Sent <LocalTime iso={open.sentAt} to="minute" />. We check it, then pay by <LocalTime iso={open.dueAt} to="minute" />.
            You&apos;ll get a notification when it&apos;s paid.
          </>
        )
      }
    />
  );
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

function RequestNow({ amount, methodId, change }: { amount: number; methodId?: string; change: ReactNode }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const onRequest = () =>
    startTransition(async () => {
      setError(null);
      try {
        await call(requestPayout(methodId));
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
