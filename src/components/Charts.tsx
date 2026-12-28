import { useEffect, useId, useMemo, useRef, useState } from "react";
import { fmtMoney } from "../format";
import type { SensitivityRow } from "../model";

/** Pick a "nice" axis step for a range (1, 2, 2.5, 5 × 10^n). */
function niceStep(range: number, targetTicks = 4): number {
  if (range <= 0) return 1;
  const raw = range / targetTicks;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return nice * mag;
}

/**
 * Cumulative cash position over 36 months with the break-even point marked.
 * Hand-rolled SVG: no chart library, ~0 KB of dependencies.
 */
export function CashFlowChart({ cumulative, paybackMonths }: { cumulative: number[]; paybackMonths: number | null }) {
  const titleId = useId();
  const descId = useId();
  const clipId = "cf" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [hover, setHover] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  // Draw at the real pixel width so labels stay readable on phones.
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => setW(Math.max(260, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const H = W < 480 ? 220 : 260;
  const pad = { l: 52, r: 12, t: 22, b: 30 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;

  const { min, max, ticks } = useMemo(() => {
    let lo = Math.min(0, ...cumulative);
    let hi = Math.max(0, ...cumulative);
    if (lo === hi) hi = lo + 1;
    const step = niceStep(hi - lo);
    lo = Math.floor(lo / step) * step;
    hi = Math.ceil(hi / step) * step;
    const t: number[] = [];
    for (let v = lo; v <= hi + step / 2; v += step) t.push(v);
    return { min: lo, max: hi, ticks: t };
  }, [cumulative]);

  const x = (m: number) => pad.l + (m / 36) * iw;
  const y = (v: number) => pad.t + ((max - v) / (max - min)) * ih;

  const line = cumulative.map((v, m) => `${m === 0 ? "M" : "L"}${x(m).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${line} L${x(36).toFixed(1)},${y(0).toFixed(1)} L${x(0).toFixed(1)},${y(0).toFixed(1)} Z`;

  const end = cumulative[cumulative.length - 1];
  const summary =
    paybackMonths === null
      ? `Cumulative cash stays below zero for all 36 months, ending at ${fmtMoney(end)}.`
      : `Cumulative cash starts at ${fmtMoney(cumulative[0])}, breaks even around month ${Math.ceil(paybackMonths)}, and ends month 36 at ${fmtMoney(end)}.`;

  const hv = hover === null ? null : cumulative[hover];

  return (
    <figure className="w-full" ref={wrapRef}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        className="block h-auto w-full touch-pan-y select-none"
        role="img"
        aria-labelledby={`${titleId} ${descId}`}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - rect.left) / rect.width) * W;
          const m = Math.round(((px - pad.l) / iw) * 36);
          setHover(m >= 0 && m <= 36 ? m : null);
        }}
        onPointerLeave={() => setHover(null)}
      >
        <title id={titleId}>Cumulative cash flow over 36 months</title>
        <desc id={descId}>{summary}</desc>
        <defs>
          <clipPath id={`${clipId}-above`}>
            <rect x={pad.l} y={pad.t} width={iw} height={Math.max(0, y(0) - pad.t)} />
          </clipPath>
          <clipPath id={`${clipId}-below`}>
            <rect x={pad.l} y={y(0)} width={iw} height={Math.max(0, H - pad.b - y(0))} />
          </clipPath>
        </defs>

        {/* Grid + y labels */}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#64748b" : "#e2e8f0"} strokeWidth={t === 0 ? 1.25 : 1} />
            <text x={pad.l - 8} y={y(t)} dy="0.35em" textAnchor="end" className="fill-slate-500" fontSize="11">
              {fmtMoney(t)}
            </text>
          </g>
        ))}

        {/* Year bands */}
        {[12, 24].map((m) => (
          <line key={m} x1={x(m)} x2={x(m)} y1={pad.t} y2={H - pad.b} stroke="#e2e8f0" strokeDasharray="3 4" />
        ))}
        {[0, 1, 2].map((yr) => (
          <text key={yr} x={x(yr * 12 + 6)} y={H - 10} textAnchor="middle" className="fill-slate-500" fontSize="11">
            Year {yr + 1}
          </text>
        ))}

        {/* Area: red below zero, teal above */}
        <path d={area} fill="#14b8a6" fillOpacity={0.16} clipPath={`url(#${clipId}-above)`} />
        <path d={area} fill="#f43f5e" fillOpacity={0.13} clipPath={`url(#${clipId}-below)`} />
        <path d={line} fill="none" stroke="#0d9488" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />

        {/* Break-even marker */}
        {paybackMonths !== null && paybackMonths > 0 && paybackMonths <= 36 && (
          <g>
            <line x1={x(paybackMonths)} x2={x(paybackMonths)} y1={pad.t} y2={H - pad.b} stroke="#0b1f3a" strokeWidth={1.25} strokeDasharray="4 3" />
            <circle cx={x(paybackMonths)} cy={y(0)} r={5} fill="#fff" stroke="#0b1f3a" strokeWidth={2} />
            <text
              x={x(paybackMonths) + (x(paybackMonths) + 150 > W - pad.r ? -8 : 8)}
              y={pad.t - 6}
              textAnchor={x(paybackMonths) + 150 > W - pad.r ? "end" : "start"}
              className="fill-navy-900"
              fontSize="12"
              fontWeight="600"
            >
              Break-even · month {Math.ceil(paybackMonths)}
            </text>
          </g>
        )}

        {/* Hover readout */}
        {hover !== null && hv !== null && (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="#94a3b8" strokeWidth={1} />
            <circle cx={x(hover)} cy={y(hv)} r={4} fill="#0d9488" />
            <g transform={`translate(${Math.min(W - pad.r - 130, Math.max(pad.l, x(hover) - 65))}, ${H - pad.b - 44})`}>
              <rect width={130} height={36} rx={6} fill="#0b1f3a" />
              <text x={10} y={15} fontSize="11" fill="#94a3b8">
                Month {hover}
              </text>
              <text x={10} y={29} fontSize="12" fontWeight="600" fill="#fff">
                {fmtMoney(hv)} cumulative
              </text>
            </g>
          </g>
        )}
      </svg>
      <figcaption className="sr-only">{summary}</figcaption>
    </figure>
  );
}

/**
 * Tornado chart: NPV when each driver moves ±25%. Bars grow from the base NPV.
 */
export function Tornado({ rows, baseNpv }: { rows: SensitivityRow[]; baseNpv: number }) {
  const vals = rows.flatMap((r) => [r.low, r.high]).concat(baseNpv);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = hi - lo || 1;
  const pos = (v: number) => ((v - lo) / span) * 100;
  const base = pos(baseNpv);

  return (
    <div>
      <ul className="space-y-3">
        {rows.map((r) => {
          const a = pos(Math.min(r.low, r.high));
          const b = pos(Math.max(r.low, r.high));
          const flat = Math.abs(r.high - r.low) < 1;
          // For each side, colour by whether NPV goes up (teal) or down (rose) vs base.
          const downEnd = Math.min(r.low, r.high);
          const upEnd = Math.max(r.low, r.high);
          const downLabel = r.low <= r.high ? "−25%" : "+25%";
          const upLabel = r.low <= r.high ? "+25%" : "−25%";
          return (
            <li key={r.key}>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
                <span className="font-medium text-slate-700">{r.label}</span>
                <span className="tabular-nums text-slate-500">
                  {flat ? (
                    "No effect"
                  ) : (
                    <>
                      <span className="text-rose-600">{fmtMoney(downEnd)}</span>
                      <span className="mx-1 text-slate-300">…</span>
                      <span className="text-teal-700">{fmtMoney(upEnd)}</span>
                    </>
                  )}
                </span>
              </div>
              <div
                className="relative h-5 rounded bg-slate-100"
                role="img"
                aria-label={
                  flat
                    ? `${r.label}: no effect on NPV`
                    : `${r.label}: NPV ${fmtMoney(downEnd)} at ${downLabel}, ${fmtMoney(upEnd)} at ${upLabel}`
                }
              >
                {!flat && (
                  <>
                    <div className="absolute inset-y-0 rounded-l bg-rose-400/80" style={{ left: `${a}%`, width: `${Math.max(0, base - a)}%` }} />
                    <div className="absolute inset-y-0 rounded-r bg-teal-500/85" style={{ left: `${base}%`, width: `${Math.max(0, b - base)}%` }} />
                  </>
                )}
                <div className="absolute inset-y-[-3px] w-0.5 bg-navy-900" style={{ left: `calc(${base}% - 1px)` }} />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-slate-500">
        Each bar shows 3-year NPV when one driver moves 25% down or up, all else held. The dark line is your current NPV of{" "}
        <span className="font-medium text-slate-700">{fmtMoney(baseNpv)}</span>.
      </p>
    </div>
  );
}
