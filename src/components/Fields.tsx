import { useEffect, useId, useState, type ReactNode } from "react";
import { fmtInt, parseNumber } from "../format";

/** Card wrapper for an input group. */
export function Card({ step, title, subtitle, children }: { step: number; title: string; subtitle: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgb(11_31_58/0.04),0_8px_24px_-12px_rgb(11_31_58/0.12)] sm:p-6">
      <header className="mb-5 flex items-start gap-3">
        <span aria-hidden className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-navy-900 text-sm font-semibold text-teal-300">
          {step}
        </span>
        <div>
          <h2 id={id} className="text-lg font-semibold tracking-tight text-navy-900">
            {title}
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>
        </div>
      </header>
      <div className="space-y-5">{children}</div>
    </section>
  );
}

/**
 * Text box that accepts friendly numbers ("2.5M", "$750k", "1,200,000").
 * Keeps its own text while focused so typing isn't fought by formatting.
 */
export function NumberBox({
  id,
  value,
  onChange,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
  prefix,
  suffix,
  ariaLabel,
  describedBy,
  className = "",
}: {
  id?: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  prefix?: string;
  suffix?: string;
  ariaLabel?: string;
  describedBy?: string;
  className?: string;
}) {
  const [text, setText] = useState(fmtInt(value));
  const [focused, setFocused] = useState(false);
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    if (!focused) setText(formatForDisplay(value));
  }, [value, focused]);

  return (
    <div
      className={`flex items-center rounded-lg border bg-white px-3 transition-colors focus-within:border-teal-600 focus-within:ring-2 focus-within:ring-teal-500/30 ${
        invalid ? "border-rose-400" : "border-slate-300"
      } ${className}`}
    >
      {prefix && <span className="mr-1 text-slate-500" aria-hidden>{prefix}</span>}
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={ariaLabel}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        className="h-10 w-full min-w-0 bg-transparent text-right font-medium tabular-nums text-navy-900 outline-none"
        value={text}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setInvalid(false);
          setText(formatForDisplay(value));
        }}
        onChange={(e) => {
          setText(e.target.value);
          const n = parseNumber(e.target.value);
          if (Number.isFinite(n)) {
            setInvalid(false);
            onChange(Math.min(max, Math.max(min, n)));
          } else {
            setInvalid(e.target.value.trim() !== "");
          }
        }}
      />
      {suffix && <span className="ml-1 whitespace-nowrap text-sm text-slate-500" aria-hidden>{suffix}</span>}
    </div>
  );
}

function formatForDisplay(v: number): string {
  if (!Number.isFinite(v)) return "0";
  if (Math.abs(v) < 1000 && !Number.isInteger(v)) return String(+v.toFixed(2));
  return fmtInt(v);
}

/** A labelled money/number field with optional helper text. */
export function Field({
  label,
  helper,
  value,
  onChange,
  prefix,
  suffix,
  min,
  max,
}: {
  label: string;
  helper?: string;
  value: number;
  onChange: (v: number) => void;
  prefix?: string;
  suffix?: string;
  min?: number;
  max?: number;
}) {
  const id = useId();
  const helpId = useId();
  return (
    <div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <label htmlFor={id} className="text-sm font-medium text-slate-700">
          {label}
        </label>
        <NumberBox id={id} value={value} onChange={onChange} prefix={prefix} suffix={suffix} min={min} max={max} describedBy={helper ? helpId : undefined} className="sm:w-48" />
      </div>
      {helper && (
        <p id={helpId} className="mt-1.5 text-xs leading-relaxed text-slate-500">
          {helper}
        </p>
      )}
    </div>
  );
}

/** Slider + number box, linear scale. */
export function SliderField({
  label,
  helper,
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
  prefix,
}: {
  label: string;
  helper?: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  prefix?: string;
}) {
  const id = useId();
  const helpId = useId();
  const fill = ((Math.min(max, Math.max(min, value)) - min) / (max - min)) * 100;
  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <label htmlFor={id} className="text-sm font-medium text-slate-700">
          {label}
        </label>
        <NumberBox value={value} onChange={onChange} min={min} max={max} suffix={suffix} prefix={prefix} ariaLabel={`${label} (exact value)`} className="w-28" />
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, value))}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-describedby={helper ? helpId : undefined}
        aria-valuetext={`${value}${suffix ?? ""}`}
        style={{ ["--fill" as string]: `${fill}%` }}
        className="mt-1"
      />
      {helper && (
        <p id={helpId} className="text-xs leading-relaxed text-slate-500">
          {helper}
        </p>
      )}
    </div>
  );
}

/** Slider on a log scale (for user counts spanning 10 to 50,000). */
export function LogSliderField({
  label,
  helper,
  value,
  onChange,
  min,
  max,
}: {
  label: string;
  helper?: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
}) {
  const id = useId();
  const helpId = useId();
  const STEPS = 1000;
  const lo = Math.log10(min);
  const hi = Math.log10(max);
  const pos = Math.round(((Math.log10(Math.max(min, Math.min(max, value || min))) - lo) / (hi - lo)) * STEPS);
  const toValue = (p: number) => {
    const raw = Math.pow(10, lo + (p / STEPS) * (hi - lo));
    // Round to 2 significant figures so the slider lands on friendly numbers.
    const mag = Math.pow(10, Math.max(0, Math.floor(Math.log10(raw)) - 1));
    return Math.round(raw / mag) * mag;
  };
  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <label htmlFor={id} className="text-sm font-medium text-slate-700">
          {label}
        </label>
        <NumberBox value={value} onChange={onChange} min={0} max={max} ariaLabel={`${label} (exact value)`} className="w-32" />
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={STEPS}
        step={1}
        value={pos}
        onChange={(e) => onChange(toValue(Number(e.target.value)))}
        aria-describedby={helper ? helpId : undefined}
        aria-valuetext={`${fmtInt(value)} users`}
        style={{ ["--fill" as string]: `${(pos / STEPS) * 100}%` }}
        className="mt-1"
      />
      <div className="relative mx-2.5 h-4 text-[11px] text-slate-400" aria-hidden>
        {[10, 100, 1000, 10000, 50000].map((t) => (
          <span key={t} className="absolute -translate-x-1/2" style={{ left: `${((Math.log10(t) - lo) / (hi - lo)) * 100}%` }}>
            {t >= 1000 ? `${t / 1000}K` : t}
          </span>
        ))}
      </div>
      {helper && (
        <p id={helpId} className="mt-1 text-xs leading-relaxed text-slate-500">
          {helper}
        </p>
      )}
    </div>
  );
}
