/** The brand's switch for the budget bar. It needs a budget to measure against. */
export default function BudgetProgressField({ checked, onChange, hasBudget }: {
  checked: boolean;
  onChange: (on: boolean) => void;
  /** Whether the budget field holds a cap (hasBudget in lib/budget-progress). */
  hasBudget: boolean;
}) {
  return (
    <label className={`flex items-start gap-3 text-sm font-semibold text-ink ${hasBudget ? "" : "opacity-60"}`}>
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 accent-current"
        checked={checked && hasBudget}
        onChange={(e) => onChange(e.target.checked)}
        disabled={!hasBudget}
      />
      <span>
        Show budget progress
        <span className="mt-0.5 block text-xs font-normal text-ink-faint">
          {hasBudget
            ? "Signed-in clippers see how much of the budget has been paid to clippers so far. Public pages show only the percentage."
            : "Set a budget cap to use this."}
        </span>
      </span>
    </label>
  );
}
