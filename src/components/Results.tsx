import { useEffect, useRef, useState } from "react";
import { fmtMoney, fmtMultiple, fmtPayback, fmtPct } from "../format";
import { SCENARIOS, type Results, type Scenario, type Verdict } from "../model";

/** Tween a number toward its target (ease-out), respecting reduced motion. */
export function useAnimatedNumber(target: number, ms = 650): number {
  const [shown, setShown] = useState(target);
  const fromRef = useRef(target);
  const shownRef = useRef(target);
  shownRef.current = shown;

  useEffect(() => {
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !Number.isFinite(target)) {
      setShown(target);
      return;
    }
    fromRef.current = shownRef.current;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(fromRef.current + (target - fromRef.current) * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);

  return shown;
}

export const VERDICT_META: Record<Verdict, { label: string; badge: string; dot: string; ring: string }> = {
  build: { label: "Build", badge: "bg-teal-500 text-navy-950", dot: "bg-teal-300", ring: "ring-teal-400/40" },
  pilot: { label: "Pilot first", badge: "bg-amber-300 text-navy-950", dot: "bg-amber-200", ring: "ring-amber-300/40" },
  "dont-build": { label: "Don't build", badge: "bg-rose-400 text-navy-950", dot: "bg-rose-200", ring: "ring-rose-300/40" },
};

export function VerdictBadge({ verdict, size = "md" }: { verdict: Verdict; size?: "sm" | "md" }) {
  const m = VERDICT_META[verdict];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold ${m.badge} ${
        size === "sm" ? "px-2.5 py-0.5 text-xs" : "px-3.5 py-1 text-sm"
      }`}
    >
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-navy-950/70" />
      {m.label}
    </span>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl bg-white/[0.06] p-3 ring-1 ring-white/10">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-300">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums text-white">{value}</dd>
      {hint && <dd className="mt-0.5 text-[11px] leading-snug text-slate-400">{hint}</dd>}
    </div>
  );
}

export function ScenarioToggle({ value, onChange, dark = false }: { value: Scenario; onChange: (s: Scenario) => void; dark?: boolean }) {
  const opts: Scenario[] = ["conservative", "base", "optimistic"];
  return (
    <div role="radiogroup" aria-label="Scenario" className={`grid grid-cols-3 rounded-lg p-1 text-xs font-medium ${dark ? "bg-white/10" : "bg-slate-100"}`}>
      {opts.map((o) => {
        const active = o === value;
        return (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o)}
            onKeyDown={(e) => {
              const idx = opts.indexOf(value);
              if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                e.preventDefault();
                onChange(opts[(idx + 1) % opts.length]);
              } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                e.preventDefault();
                onChange(opts[(idx + opts.length - 1) % opts.length]);
              }
            }}
            tabIndex={active ? 0 : -1}
            className={`rounded-md px-2 py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-400 ${
              active ? (dark ? "bg-teal-500 text-navy-950" : "bg-white text-navy-900 shadow-sm") : dark ? "text-slate-300 hover:text-white" : "text-slate-600 hover:text-navy-900"
            }`}
          >
            {SCENARIOS[o].label}
          </button>
        );
      })}
    </div>
  );
}

/** The headline results card (navy). */
export function ResultsPanel({
  r,
  scenario,
  onScenario,
}: {
  r: Results;
  scenario: Scenario;
  onScenario: (s: Scenario) => void;
}) {
  const npvShown = useAnimatedNumber(r.npv);
  const be = r.breakEvenAdoptionPct;
  const beText = be === null ? "Not reachable" : be > 100 ? ">100% (unreachable)" : fmtPct(Math.ceil(be));

  return (
    <section aria-labelledby="results-heading" className={`rounded-2xl bg-navy-900 p-5 text-white shadow-xl ring-1 sm:p-6 ${VERDICT_META[r.verdict].ring}`}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="results-heading" className="text-sm font-semibold uppercase tracking-wider text-teal-300">
          Results
        </h2>
        <VerdictBadge verdict={r.verdict} />
      </div>

      <div className="mt-4">
        <p className="text-sm text-slate-300">3-year NPV at 8%</p>
        <p className={`mt-1 text-4xl font-bold tracking-tight tabular-nums sm:text-5xl ${r.npv < 0 ? "text-rose-300" : "text-white"}`} aria-live="polite" aria-atomic="true">
          <span className="sr-only">Net present value: </span>
          {fmtMoney(npvShown)}
        </p>
        <p className="mt-3 text-[15px] leading-relaxed text-slate-200">{r.verdictReason}</p>
      </div>

      <div className="mt-5">
        <ScenarioToggle value={scenario} onChange={onScenario} dark />
        <p className="mt-2 text-right text-xs">
          <a href="#scenarios" className="text-slate-300 underline decoration-slate-500 underline-offset-4 hover:text-white">
            What do the scenarios change?
          </a>
        </p>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-2.5">
        <Stat label="Payback" value={fmtPayback(r.paybackMonths, r.neverPaysBack)} />
        <Stat label="ROI multiple" value={fmtMultiple(r.roiMultiple)} hint="3-yr value ÷ 3-yr cost" />
        <Stat label="Gross value / yr" value={fmtMoney(r.grossAnnualValue)} hint="At full adoption" />
        <Stat label="Trust-adjusted / yr" value={fmtMoney(r.trustAdjustedAnnualValue)} hint={`At ${Math.round(r.trustScore)}% trust`} />
        <Stat label="Break-even adoption" value={beText} hint="Year-3 users needed for NPV = 0" />
        <Stat label="Value per decision" value={r.valuePerDecision === null ? "—" : fmtMoney(r.valuePerDecision)} hint="Trust-adjusted, at full adoption" />
      </dl>

      <div className="mt-5">
        <p className="text-[11px] font-medium uppercase tracking-wide text-slate-300">Net cash flow by year</p>
        <div className="mt-2 grid grid-cols-4 gap-2 text-center text-sm tabular-nums">
          {[
            { k: "Build", v: r.cumulative[0] },
            { k: "Year 1", v: r.yearlyNet[0] },
            { k: "Year 2", v: r.yearlyNet[1] },
            { k: "Year 3", v: r.yearlyNet[2] },
          ].map(({ k, v }) => (
            <div key={k} className="rounded-lg bg-white/[0.04] px-1 py-2 ring-1 ring-white/10">
              <div className="text-[11px] text-slate-400">{k}</div>
              <div className={`font-semibold ${v < 0 ? "text-rose-300" : "text-teal-300"}`}>{fmtMoney(v)}</div>
            </div>
          ))}
        </div>
      </div>

      {r.trustForfeit > 0 && (
        <p className="mt-5 rounded-lg bg-amber-300/10 px-3 py-2.5 text-sm leading-snug text-amber-100 ring-1 ring-amber-300/25">
          At {Math.round(r.trustScore)}% trust, you forfeit <strong className="font-semibold text-amber-50">{fmtMoney(r.trustForfeit)}</strong> of value every year.
        </p>
      )}
    </section>
  );
}
