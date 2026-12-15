import { Suspense } from "react";
import Header from "@/components/Header";
import PayoutHistory from "@/components/PayoutHistory";
import PayoutMethods from "@/components/PayoutMethods";
import RequestPayoutCard, { PayoutCardLoading } from "@/components/RequestPayoutCard";
import { HeadLink, SectionHead } from "@/components/ui";
import WarmLink from "@/components/WarmLink";
import { getSessionUser } from "@/lib/auth";
import { destinationOf, getOwed, type PayoutDestination } from "@/lib/clipper-money";
import { readLastRefusal, readPayoutMethods, readUserPayouts } from "@/lib/db";
import { summarizePayouts, type PayoutSummary } from "@/lib/payout-history";
import type { SavedPayoutMethod } from "@/lib/types";

/** Owners see the whole address here, to spot a typo; it is masked everywhere else. */
const inFull = (address: string) => address;

/** Prices the balance from the view history, so it streams in after the page. */
async function Balance({ summary, destination }: { summary: PayoutSummary | null; destination: PayoutDestination }) {
  const owed = await getOwed();
  return <RequestPayoutCard available={owed?.total ?? null} requested={summary?.requested ?? null} open={summary?.open ?? null} destination={destination} onPayments />;
}

export default async function PaymentsRoute() {
  // Null in demo mode.
  const userId = (await getSessionUser())?.id ?? "";
  void getOwed(); // The slowest read: start it now, Balance waits for it.
  const [payouts, methods, refusedAt] = await Promise.all([
    readUserPayouts(userId),
    readPayoutMethods(userId),
    readLastRefusal(userId),
  ]);
  const summary = payouts && summarizePayouts(payouts, Date.now());
  const openAddress = summary?.requests.filter((r) => r.status !== "paid").at(-1)?.address ?? null;

  return (
    <>
      <Header title="Payments" subtitle={subtitle(summary, methods)} />
      <div className="space-y-8 px-4 py-6 sm:px-8 sm:py-8">
        {refusedAt && summary && refusedSince(refusedAt, summary) && <NotApproved />}
        <section aria-labelledby="balance-heading">
          <SectionHead id="balance-heading" title="Your balance">
            <HeadLink href="/docs/payouts">How payouts work</HeadLink>
          </SectionHead>
          <Suspense fallback={<PayoutCardLoading />}>
            <Balance summary={summary} destination={destinationOf(methods, inFull)} />
          </Suspense>
        </section>
        <PayoutMethods methods={methods} openAddress={openAddress} />
        <PayoutHistory summary={summary} />
      </div>
    </>
  );
}

function subtitle(summary: PayoutSummary | null, methods: SavedPayoutMethod[] | null) {
  if (summary?.open?.late) return "Your request is late";
  if (methods?.length === 0 && summary && !summary.open) {
    return (
      <span>
        <span aria-hidden className="mr-2 inline-block h-2 w-2 rounded-full bg-status-warning" />
        Add a payout method to get your money
      </span>
    );
  }
  return "Paid within 24 hours of a request";
}

/** A refused request is deleted, so only a newer one makes the notice old. */
function refusedSince(refusedAt: string, { requests }: PayoutSummary): boolean {
  return requests.every((r) => Date.parse(r.requestedAt) < Date.parse(refusedAt));
}

function NotApproved() {
  const link = "whitespace-nowrap font-semibold text-ink underline underline-offset-2";
  return (
    <div className="rounded-card border border-line/15 bg-surface px-4 py-3.5 text-sm text-ink-soft">
      <strong className="text-ink">Your last request, or the part not yet paid, was not approved.</strong> Money from clips that aren&apos;t flagged is back
      in your balance.{" "}
      <WarmLink href="/dashboard/clips" className={link}>
        See your clips
      </WarmLink>{" "}
      or{" "}
      <WarmLink href="/dashboard/support" className={link}>
        ask support why
      </WarmLink>
      .
    </div>
  );
}
