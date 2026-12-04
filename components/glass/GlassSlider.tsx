"use client";

import { useState, type CSSProperties } from "react";

/**
 * The bare Liquid Glass range (iOS 26 style): an inset glass groove, a lit
 * ink fill and a white glass knob that swells into a clear, refracting lens
 * while dragged — the same material and spring as the nav lens.
 *
 * A real <input type="range"> sits on top (transparent) and does all the
 * work: pointer, touch, keyboard, screen readers. The visuals only mirror it.
 */
export function GlassRange({
  min,
  max,
  step,
  value,
  onChange,
  ariaLabel,
  ariaValueText,
  onActiveChange,
  className = "",
}: {
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
  ariaLabel: string;
  ariaValueText?: string;
  onActiveChange?: (active: boolean) => void;
  className?: string;
}) {
  const [active, setActive] = useState(false);
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  const set = (a: boolean) => {
    setActive(a);
    onActiveChange?.(a);
  };
  const end = () => set(false);

  return (
    <div className={`lg-slider ${className}`} data-active={active ? "" : undefined} style={{ "--pct": pct } as CSSProperties}>
      <div className="lg-slider-track">
        <div className="lg-slider-fill" />
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerDown={() => set(true)}
        onPointerUp={end}
        onPointerCancel={end}
        onBlur={end}
        onKeyUp={end}
        className="lg-slider-input"
        aria-label={ariaLabel}
        aria-valuetext={ariaValueText}
      />
      <div className="lg-slider-thumb" aria-hidden />
    </div>
  );
}

/** Labelled slider: name + live value on top, the glass range, min/max below. */
export default function GlassSlider({
  label,
  display,
  min,
  max,
  step,
  value,
  minLabel,
  maxLabel,
  onChange,
  ariaLabel,
  ariaValueText,
}: {
  label: string;
  display: string;
  min: number;
  max: number;
  step: number;
  value: number;
  minLabel: string;
  maxLabel: string;
  onChange: (v: number) => void;
  ariaLabel: string;
  ariaValueText?: string;
}) {
  const [active, setActive] = useState(false);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-sm font-semibold text-ink">{label}</span>
        <span className={`display shrink-0 text-xl text-ink tnum transition-transform duration-200 ${active ? "scale-105" : ""}`}>
          {display}
        </span>
      </div>
      <GlassRange
        className="mt-4"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={onChange}
        ariaLabel={ariaLabel}
        ariaValueText={ariaValueText ?? display}
        onActiveChange={setActive}
      />
      <div className="mt-2 flex justify-between text-xs text-ink-faint tnum">
        <span>{minLabel}</span>
        <span>{maxLabel}</span>
      </div>
    </div>
  );
}
