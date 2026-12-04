"use client";

import { useRef } from "react";
import { useLiquidLens } from "./LiquidLens";

export type Segment<T extends string> = { value: T; label: string; short?: string };

/**
 * Single-choice segmented control in a glass pill, with the Liquid Glass
 * lens on the chosen option (it springs to the new choice, magnifying and
 * lighting what it crosses). `short` labels are used on phones so every
 * option fits on one row.
 */
export default function GlassSegmented<T extends string>({
  options,
  value,
  onChange,
  labelledBy,
}: {
  options: Segment<T>[];
  value: T;
  onChange: (v: T) => void;
  labelledBy?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const active = options.findIndex((o) => o.value === value);
  const { handlers, lensProps, activeLayerProps } = useLiquidLens(ref, active);
  const body = (o: Segment<T>) =>
    o.short ? (
      <>
        <span className="sm:hidden">{o.short}</span>
        <span className="hidden sm:inline">{o.label}</span>
      </>
    ) : (
      o.label
    );
  const itemCls = "lg-item flex min-h-[40px] flex-1 items-center justify-center whitespace-nowrap rounded-full px-3 text-sm font-semibold sm:flex-none sm:px-4";

  return (
    <div ref={ref} {...handlers} role="group" aria-labelledby={labelledBy} className="lg-track w-full p-1 sm:inline-flex sm:w-auto">
      {options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          data-lens-item
          aria-pressed={i === active}
          onClick={() => onChange(o.value)}
          className={itemCls}
        >
          {body(o)}
        </button>
      ))}
      <div {...activeLayerProps} className={`${activeLayerProps.className} flex p-1`}>
        {options.map((o) => (
          <span key={o.value} className={itemCls}>
            {body(o)}
          </span>
        ))}
      </div>
      <span {...lensProps} />
    </div>
  );
}
