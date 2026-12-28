/** Number formatting helpers. All money is USD. */

const MINUS = "\u2212"; // true minus sign reads better than a hyphen in big numbers

/** $1.2M, $850K, $7.5K, $120. Negative values get a leading minus. */
export function fmtMoney(x: number, opts: { precise?: boolean } = {}): string {
  if (!Number.isFinite(x)) return "—";
  const a = Math.abs(x);
  let s: string;
  if (a >= 1e9) s = `$${trim((a / 1e9).toFixed(2))}B`;
  else if (a >= 1e6) s = `$${trim((a / 1e6).toFixed(a >= 1e8 ? 0 : a >= 1e7 ? 1 : 2))}M`;
  else if (a >= 1e3) s = `$${trim((a / 1e3).toFixed(a >= 1e5 ? 0 : 1))}K`;
  else s = `$${Math.round(a).toLocaleString("en-US")}`;
  if (opts.precise) s = `$${Math.round(a).toLocaleString("en-US")}`;
  return x < 0 && Math.round(a) !== 0 ? `${MINUS}${s}` : s;
}

/** $1,234,567 */
export function fmtMoneyFull(x: number): string {
  if (!Number.isFinite(x)) return "—";
  const s = `$${Math.round(Math.abs(x)).toLocaleString("en-US")}`;
  return x < 0 && Math.round(Math.abs(x)) !== 0 ? `${MINUS}${s}` : s;
}

export function fmtInt(x: number): string {
  return Number.isFinite(x) ? Math.round(x).toLocaleString("en-US") : "—";
}

export function fmtPct(x: number, digits = 0): string {
  return Number.isFinite(x) ? `${x.toFixed(digits)}%` : "—";
}

export function fmtMultiple(x: number | null): string {
  if (x === null || !Number.isFinite(x)) return "—";
  return `${x >= 10 ? x.toFixed(0) : x.toFixed(1)}×`;
}

export function fmtPayback(months: number | null, never: boolean): string {
  if (months === null) return never ? "Never" : ">36 months";
  if (months === 0) return "Immediate";
  const m = Math.ceil(months);
  return `${m} month${m === 1 ? "" : "s"}`;
}

function trim(s: string): string {
  return s.includes(".") ? s.replace(/\.?0+$/, "") : s;
}

/**
 * Parse a money or number string typed by a person: "2.5M", "$750k", "1,200,000".
 * Returns NaN when it can't be read.
 */
export function parseNumber(raw: string): number {
  const s = raw.trim().toLowerCase().replace(/[$,\s_]/g, "");
  if (s === "") return NaN;
  const m = s.match(/^(-?\d*\.?\d+)([kmb])?$/);
  if (!m) return NaN;
  const n = parseFloat(m[1]);
  const mult = m[2] === "k" ? 1e3 : m[2] === "m" ? 1e6 : m[2] === "b" ? 1e9 : 1;
  return n * mult;
}
