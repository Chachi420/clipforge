"use client";
import { PAYOUT_METHOD_LABELS, type PayoutMethod } from "@/lib/types";
import { PAYOUT_METHODS } from "@/lib/campaign-payout-methods";

interface PayoutMethodsFieldProps {
  value: PayoutMethod[];
  onChange: (next: PayoutMethod[]) => void;
}

/** Multi-select of the methods a campaign pays clippers with. */
export default function PayoutMethodsField({ value, onChange }: PayoutMethodsFieldProps) {
  function toggle(m: PayoutMethod) {
    onChange(value.includes(m) ? value.filter((x) => x !== m) : PAYOUT_METHODS.filter((x) => x === m || value.includes(x)));
  }

  return (
    // A fieldset, not <Field>: Field is a <label>, and a label around buttons
    // makes a tap on the heading toggle the first one.
    <fieldset>
      <legend className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-faint">
        Payout methods (to clippers)
      </legend>
      <div className="flex flex-wrap gap-2">
        {PAYOUT_METHODS.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => toggle(m)}
            aria-pressed={value.includes(m)}
            className={`rounded-xl border px-4 py-2 text-sm font-semibold transition ${
              value.includes(m)
                ? "border-electric-deep/60 bg-electric/20 text-ink"
                : "border-line/10 bg-surface text-ink-soft hover:text-ink"
            }`}
          >
            {PAYOUT_METHOD_LABELS[m]}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
