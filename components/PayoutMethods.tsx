"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { openAddPayoutMethod } from "@/components/RequestPayoutCard";
import { Badge, Button, Card, Dialog, Field, SectionHead, inputCls } from "@/components/ui";
import WarmLink from "@/components/WarmLink";
import { addPaymentMethod, deletePaymentMethod, setDefaultPaymentMethod } from "@/lib/actions";
import { call } from "@/lib/action-result";
import { PAYOUT_METHODS } from "@/lib/campaign-payout-methods";
import { PAYOUT_METHOD_LABELS, type PayoutMethod, type SavedPayoutMethod } from "@/lib/types";

const nameOf = (m: SavedPayoutMethod) => `${PAYOUT_METHOD_LABELS[m.type]}, ${m.address}`;
const textButton =
  "min-h-[44px] rounded-full px-3 text-sm font-medium transition-colors hover:bg-ink/5 disabled:pointer-events-none disabled:opacity-40";

type Props = {
  methods: SavedPayoutMethod[] | null;
  /** Where the request still waiting was sent. */
  openAddress: string | null;
};

/** Where payouts go. The first method is the one that gets the money. */
export default function PayoutMethods({ methods, openAddress }: Props) {
  const adding = useSearchParams().get("add") === "1";
  const [addedId, setAddedId] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; message: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // The actions revalidate, so the new list arrives with their answer.
  function run(id: string, action: () => Promise<unknown>) {
    setBusyId(id);
    setError(null);
    startTransition(async () => {
      try {
        await action();
        setAddedId(null);
      } catch (e) {
        setError({ id, message: e instanceof Error ? e.message : "Something went wrong. Please try again." });
      }
    });
  }
  const sendTo = (id: string) => run(id, () => call(setDefaultPaymentMethod(id)));

  function remove(method: SavedPayoutMethod, all: SavedPayoutMethod[]) {
    const [next] = all.filter((m) => m.id !== method.id);
    let after = "You can't request a payout until you add another one.";
    if (next) after = `Future payouts go to ${nameOf(next)}.`;
    if (window.confirm(`Remove ${nameOf(method)}?\n\n${after}`)) run(method.id, () => call(deletePaymentMethod(method.id)));
  }

  function closeDialog() {
    window.history.replaceState(null, "", window.location.pathname);
  }

  const current = methods?.[0];
  const added = methods?.find((m) => m.id === addedId && m.id !== current?.id);

  let list: ReactNode;
  if (!methods) {
    list = <p className="text-sm text-ink-soft">We couldn&apos;t load your payout methods. Refresh the page to try again.</p>;
  } else if (!current) {
    list = (
      <div className="rounded-card border border-dashed border-line/25 p-6">
        <p className="font-semibold text-ink">Your payout methods will show here</p>
        <p className="mt-1 text-sm text-ink-soft">You can add UPI, PayPal, USDT or USDC.</p>
      </div>
    );
  } else {
    list = (
      <Card>
        <ul className="divide-y divide-line/10">
          {methods.map((m) => (
            <li key={m.id} className="px-4 py-2.5 sm:px-5">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <div className="min-w-0 py-1.5">
                  <p className="font-semibold text-ink">{PAYOUT_METHOD_LABELS[m.type]}</p>
                  <p className="break-all text-sm text-ink-soft">{m.address}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  {m === current ? (
                    <Badge tone="success">Payouts go here</Badge>
                  ) : (
                    <button
                      type="button"
                      onClick={() => sendTo(m.id)}
                      disabled={pending}
                      aria-label={`Send payouts to ${nameOf(m)}`}
                      className={`${textButton} -ml-3 text-ink sm:ml-0`}
                    >
                      Send payouts here
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => remove(m, methods)}
                    disabled={pending}
                    aria-label={`Remove ${nameOf(m)}`}
                    className={`${textButton} text-status-error`}
                  >
                    {pending && busyId === m.id ? "Saving…" : "Remove"}
                  </button>
                </div>
              </div>
              {error?.id === m.id && (
                <p role="alert" className="pb-2 text-sm text-status-error">
                  {error.message}
                </p>
              )}
            </li>
          ))}
        </ul>
      </Card>
    );
  }

  return (
    <section aria-labelledby="methods-heading">
      <SectionHead id="methods-heading" title="Payout methods">
        {current && (
          <button type="button" onClick={openAddPayoutMethod} className={`${textButton} -my-3 -mr-3 text-ink`}>
            Add another method
          </button>
        )}
      </SectionHead>
      {added && current && (
        <div role="status" className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-card border border-line/15 bg-ink/[0.05] p-4 sm:p-5">
          <div className="min-w-0">
            <p className="break-words font-semibold text-ink">Saved. Send future payouts to {nameOf(added)}?</p>
            <p className="mt-0.5 break-words text-sm text-ink-soft">Right now they go to {nameOf(current)}.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => sendTo(added.id)} disabled={pending}>
              {pending && busyId === added.id ? "Saving…" : "Yes, use this one"}
            </Button>
            <Button variant="quiet" onClick={() => setAddedId(null)} disabled={pending}>
              Keep the old one
            </Button>
          </div>
        </div>
      )}
      {list}
      {openAddress && (
        <p className="mt-3 break-words text-sm text-ink-soft">
          Your open request still goes to {openAddress}. Wrong ID?{" "}
          <WarmLink href="/dashboard/support" className="font-semibold text-ink underline underline-offset-2">
            Tell support now
          </WarmLink>
        </p>
      )}
      {adding && <AddDialog onClose={closeDialog} onAdded={setAddedId} />}
    </section>
  );
}

const CRYPTO_INPUT = { label: "Wallet address (Ethereum)", placeholder: "0x…", inputMode: "text" } as const;
const INPUT: Record<PayoutMethod, { label: string; placeholder: string; inputMode: "email" | "text" }> = {
  paypal: { label: "PayPal email", placeholder: "you@example.com", inputMode: "email" },
  upi: { label: "UPI ID", placeholder: "name@okbank", inputMode: "email" },
  usdt_eth: CRYPTO_INPUT,
  usdc_eth: CRYPTO_INPUT,
};

function AddDialog({ onClose, onAdded }: { onClose: () => void; onAdded: (id: string) => void }) {
  const [type, setType] = useState<PayoutMethod>(PAYOUT_METHODS[0]);
  const [address, setAddress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const input = INPUT[type];

  function save(e: FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        const { id } = await call(addPaymentMethod(type, address));
        onAdded(id);
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      }
    });
  }

  return (
    <Dialog title="Add payout method" onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <Field label="Method">
          <select autoFocus className={inputCls} value={type} onChange={(e) => setType(e.target.value as PayoutMethod)}>
            {PAYOUT_METHODS.map((m) => (
              <option key={m} value={m}>
                {PAYOUT_METHOD_LABELS[m]}
              </option>
            ))}
          </select>
        </Field>
        <Field label={input.label}>
          <input
            className={inputCls}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder={input.placeholder}
            inputMode={input.inputMode}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
        </Field>
        <p className="text-sm text-ink-soft">Check it letter by letter. Money sent to a wrong one may not come back.</p>
        {error && (
          <p role="alert" className="text-sm text-status-error">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending || !address.trim()}>
            {pending ? "Saving…" : "Add method"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
