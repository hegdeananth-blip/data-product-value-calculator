/**
 * model.ts — every formula behind "Price It Before You Build It".
 *
 * Design principles
 * -----------------
 * 1. Pure functions only. No React, no DOM, no side effects, so the whole
 *    model is unit-testable and auditable in one file.
 * 2. All money is annual USD unless a name says otherwise.
 * 3. Value is entered "at full adoption" (100% of the named users active).
 *    Every value stream then scales with the adoption ramp, because a data
 *    product nobody uses produces no value — not even retired spend, since
 *    you cannot switch off the old report until people have moved.
 * 4. Value is haircut by data trust (trust / 100): nobody acts on data they
 *    don't trust.
 * 5. Cash flows are modelled monthly over a 36-month horizon (for payback and
 *    the chart) and rolled up into Year 1/2/3 for the NPV.
 *
 * Timeline conventions (documented in the README and in "How this works")
 * -----------------------------------------------------------------------
 * - Month 0: the one-time build cost is spent (undiscounted).
 * - Months 1..T (T = time to first value): no benefits, no run cost. The
 *   build cost is assumed to fund the build period.
 * - Month T+1 onwards: the product is live. Monthly benefit =
 *   trust-adjusted annual value × adoption for that year ÷ 12. Monthly run
 *   cost = annual run cost ÷ 12.
 * - Year y (y = 1,2,3) cash flow = sum of months 12(y-1)+1 .. 12y.
 * - NPV = −build + Σ_y CF_y / (1 + r)^y, r = 8%.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Inputs {
  /** Named users who could use the product (10–50,000 in the UI; 0 allowed). */
  users: number;
  /** Decisions or actions per user per month the product influences. */
  decisionsPerUserMonth: number;
  /** Share of users active in each year, 0–100. */
  adoptionY1: number;
  adoptionY2: number;
  adoptionY3: number;

  /** Productivity: hours saved per active user per month. */
  hoursSavedPerUserMonth: number;
  /** Fully loaded cost of an hour of a user's time, USD. */
  loadedHourlyCost: number;
  /** Incremental annual revenue attributed to the product, USD. */
  annualRevenue: number;
  /** How confident you are that revenue is really caused by the product, 0–100. */
  revenueAttributionPct: number;
  /** Expected annual loss avoided (probability × impact), USD. */
  annualRiskAvoided: number;
  /** Annual spend retired (reports, vendors, manual processes), USD. */
  annualCostAvoided: number;

  /** Data trust sub-scores, each 0–100. The trust score is their average. */
  trustFreshness: number;
  trustQuality: number;
  trustLineage: number;
  trustOwnership: number;

  /** One-time build cost, USD. */
  buildCost: number;
  /** Annual run cost once live (platform, people, governance), USD. */
  annualRunCost: number;
  /** Months from funding to first value (0–36). */
  timeToValueMonths: number;
}

export type Scenario = "conservative" | "base" | "optimistic";

/** Scenario lens: multiplies every value stream and shifts trust. */
export const SCENARIOS: Record<Scenario, { valueFactor: number; trustShift: number; label: string }> = {
  conservative: { valueFactor: 0.6, trustShift: -10, label: "Conservative" },
  base: { valueFactor: 1.0, trustShift: 0, label: "Base" },
  optimistic: { valueFactor: 1.4, trustShift: 10, label: "Optimistic" },
};

export const DISCOUNT_RATE = 0.08;
export const HORIZON_MONTHS = 36;
/** Payback threshold (months) below which a positive-NPV product is a "Build". */
export const BUILD_PAYBACK_MONTHS = 18;
/** Trust score below which even a positive-NPV product should be piloted first. */
export const PILOT_TRUST_THRESHOLD = 50;

export type Verdict = "build" | "pilot" | "dont-build";

export interface ValueBreakdown {
  productivity: number;
  revenue: number;
  risk: number;
  costAvoided: number;
}

export interface Results {
  /** Trust score actually applied (after scenario shift), 0–100. */
  trustScore: number;
  /** Value by stream at full adoption, before the trust haircut. */
  breakdown: ValueBreakdown;
  /** Gross annual value at full adoption (before trust). */
  grossAnnualValue: number;
  /** Trust-adjusted annual value at full adoption. */
  trustAdjustedAnnualValue: number;
  /** Annual value forfeited to low trust: gross − trust-adjusted. */
  trustForfeit: number;
  /** Net cash flow for Year 1, 2, 3 (benefits − run cost; build excluded). */
  yearlyNet: [number, number, number];
  /** Benefits for Year 1, 2, 3 (trust-adjusted, adoption-weighted). */
  yearlyBenefit: [number, number, number];
  /** Run cost for Year 1, 2, 3. */
  yearlyRunCost: [number, number, number];
  /** 3-year NPV at DISCOUNT_RATE, including the build cost at t = 0. */
  npv: number;
  /** Cumulative undiscounted cash position at the end of months 0..36. */
  cumulative: number[];
  /** Payback in months (fractional), or null if not reached within 36 months. */
  paybackMonths: number | null;
  /** If payback is null: true when the product never pays back (steady-state net ≤ 0). */
  neverPaysBack: boolean;
  /** Total 3-year benefits ÷ total 3-year cost (build + run). Null if cost is 0. */
  roiMultiple: number | null;
  /**
   * Steady-state (Year 3) adoption needed for NPV = 0, keeping the shape of
   * the ramp, as a percentage of users. Can exceed 100 (unreachable).
   * Null if no adoption level can break even (e.g. zero value).
   */
  breakEvenAdoptionPct: number | null;
  /** Trust-adjusted value per influenced decision at full adoption, or null. */
  valuePerDecision: number | null;
  verdict: Verdict;
  verdictReason: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Clamp to [lo, hi]; non-finite values become lo. */
export function clamp(x: number, lo: number, hi: number): number {
  if (!Number.isFinite(x)) return lo;
  return Math.min(hi, Math.max(lo, x));
}

/** Treat negatives and NaN as zero for money and counts. */
const nonNeg = (x: number) => (Number.isFinite(x) && x > 0 ? x : 0);

/** Average of the four trust sub-scores, clamped to 0–100. */
export function trustScore(i: Inputs): number {
  const subs = [i.trustFreshness, i.trustQuality, i.trustLineage, i.trustOwnership].map((s) =>
    clamp(s, 0, 100),
  );
  return subs.reduce((a, b) => a + b, 0) / subs.length;
}

/**
 * Annual value by stream at full adoption, before trust.
 * - Productivity = users × hours saved / month × 12 × loaded hourly cost
 * - Revenue      = incremental revenue × attribution confidence
 * - Risk         = expected annual loss avoided (already probability × impact)
 * - Cost avoided = annual spend retired
 */
export function valueBreakdown(i: Inputs, valueFactor = 1): ValueBreakdown {
  const f = nonNeg(valueFactor);
  return {
    productivity: nonNeg(i.users) * nonNeg(i.hoursSavedPerUserMonth) * 12 * nonNeg(i.loadedHourlyCost) * f,
    revenue: nonNeg(i.annualRevenue) * (clamp(i.revenueAttributionPct, 0, 100) / 100) * f,
    risk: nonNeg(i.annualRiskAvoided) * f,
    costAvoided: nonNeg(i.annualCostAvoided) * f,
  };
}

/** Net present value of a build cost at t=0 and yearly cash flows at t=1..n. */
export function npv(rate: number, upfront: number, yearly: number[]): number {
  return yearly.reduce((acc, cf, idx) => acc + cf / Math.pow(1 + rate, idx + 1), -upfront);
}

/**
 * Payback from a cumulative series indexed by month (index 0 = month 0).
 * Returns the fractional month where the cumulative position first reaches
 * zero (linear interpolation inside the month), 0 if it starts at ≥ 0, or
 * null if it never does within the series.
 */
export function paybackFromCumulative(cumulative: number[]): number | null {
  if (cumulative.length === 0) return null;
  if (cumulative[0] >= 0) return 0;
  for (let m = 1; m < cumulative.length; m++) {
    if (cumulative[m] >= 0) {
      const prev = cumulative[m - 1];
      const step = cumulative[m] - prev;
      return step > 0 ? m - 1 + -prev / step : m;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Core cash-flow engine
// ---------------------------------------------------------------------------

interface CashFlowOptions {
  /** Multiplier on all value streams (scenario). */
  valueFactor?: number;
  /** Additive shift on the trust score (scenario), result clamped 0–100. */
  trustShift?: number;
  /** Multiplier on the adoption ramp (sensitivity / break-even). Not capped. */
  adoptionFactor?: number;
  /** Cap each year's adoption at 100%. True for user-facing results. */
  capAdoption?: boolean;
}

interface CashFlows {
  trust: number;
  breakdown: ValueBreakdown;
  gross: number;
  adjusted: number;
  monthlyNet: number[]; // months 1..36 (index 0 = month 1)
  yearlyBenefit: [number, number, number];
  yearlyRunCost: [number, number, number];
  yearlyNet: [number, number, number];
}

function cashFlows(i: Inputs, opts: CashFlowOptions = {}): CashFlows {
  const { valueFactor = 1, trustShift = 0, adoptionFactor = 1, capAdoption = true } = opts;

  const trust = clamp(trustScore(i) + trustShift, 0, 100);
  const breakdown = valueBreakdown(i, valueFactor);
  const gross = breakdown.productivity + breakdown.revenue + breakdown.risk + breakdown.costAvoided;
  const adjusted = gross * (trust / 100);

  const ramp = [i.adoptionY1, i.adoptionY2, i.adoptionY3].map((a) => {
    const share = (clamp(a, 0, 100) / 100) * nonNeg(adoptionFactor);
    return capAdoption ? Math.min(1, share) : share;
  });

  const ttv = clamp(i.timeToValueMonths, 0, HORIZON_MONTHS);
  const monthlyRun = nonNeg(i.annualRunCost) / 12;

  const monthlyNet: number[] = [];
  const yearlyBenefit: [number, number, number] = [0, 0, 0];
  const yearlyRunCost: [number, number, number] = [0, 0, 0];

  for (let m = 1; m <= HORIZON_MONTHS; m++) {
    const y = Math.floor((m - 1) / 12); // 0, 1, 2
    // Fraction of month m that is live (supports fractional time-to-value).
    const live = clamp(m - ttv, 0, 1);
    const benefit = (adjusted * ramp[y] * live) / 12;
    const run = monthlyRun * live;
    yearlyBenefit[y] += benefit;
    yearlyRunCost[y] += run;
    monthlyNet.push(benefit - run);
  }

  const yearlyNet: [number, number, number] = [
    yearlyBenefit[0] - yearlyRunCost[0],
    yearlyBenefit[1] - yearlyRunCost[1],
    yearlyBenefit[2] - yearlyRunCost[2],
  ];

  return { trust, breakdown, gross, adjusted, monthlyNet, yearlyBenefit, yearlyRunCost, yearlyNet };
}

/** NPV only — used by sensitivity analysis and break-even search. */
export function npvFor(i: Inputs, opts: CashFlowOptions = {}): number {
  const cf = cashFlows(i, opts);
  return npv(DISCOUNT_RATE, nonNeg(i.buildCost), cf.yearlyNet);
}

/**
 * Break-even adoption. NPV is linear in the (uncapped) adoption factor s:
 *   NPV(s) = −build − PV(run) + s × PV(benefits at s = 1)
 * so s* = (build + PV(run)) / PV(benefits). We report s* × Year-3 adoption,
 * i.e. the steady-state share of users that must be active, keeping the ramp's
 * shape (Year 1 and Year 2 scale proportionally).
 */
export function breakEvenAdoption(i: Inputs, opts: Omit<CashFlowOptions, "adoptionFactor" | "capAdoption"> = {}): number | null {
  const cf = cashFlows(i, { ...opts, adoptionFactor: 1, capAdoption: false });
  const pvBenefit = cf.yearlyBenefit.reduce((acc, b, idx) => acc + b / Math.pow(1 + DISCOUNT_RATE, idx + 1), 0);
  const pvRun = cf.yearlyRunCost.reduce((acc, c, idx) => acc + c / Math.pow(1 + DISCOUNT_RATE, idx + 1), 0);
  const y3 = clamp(i.adoptionY3, 0, 100);
  if (pvBenefit <= 0 || y3 <= 0) return null;
  const s = (nonNeg(i.buildCost) + pvRun) / pvBenefit;
  return s * y3;
}

// ---------------------------------------------------------------------------
// Verdict
// ---------------------------------------------------------------------------

/**
 * Verdict rules (from the spec):
 * - Don't build: NPV ≤ 0
 * - Build:       NPV > 0 and payback < 18 months (and trust ≥ 50)
 * - Pilot first: NPV > 0 but payback 18–36 months, or trust < 50
 */
export function verdictFor(npvValue: number, paybackMonths: number | null, trust: number): Verdict {
  if (!(npvValue > 0)) return "dont-build";
  if (trust < PILOT_TRUST_THRESHOLD) return "pilot";
  if (paybackMonths !== null && paybackMonths < BUILD_PAYBACK_MONTHS) return "build";
  return "pilot";
}

const usd = (x: number) => {
  const a = Math.abs(x);
  const s = a >= 1e9 ? `$${(a / 1e9).toFixed(1)}B` : a >= 1e6 ? `$${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `$${Math.round(a / 1e3)}K` : `$${Math.round(a)}`;
  return x < 0 ? `−${s}` : s;
};

/** One plain-English sentence explaining the verdict, generated from the numbers. */
export function explainVerdict(r: Pick<Results, "verdict" | "npv" | "paybackMonths" | "trustScore" | "trustAdjustedAnnualValue" | "breakEvenAdoptionPct" | "grossAnnualValue">): string {
  const pb = r.paybackMonths === null ? null : Math.ceil(r.paybackMonths);
  if (r.verdict === "build") {
    return `It returns ${usd(r.npv)} in today's money over three years and pays back in ${pb} months, so fund it and hold the team to the adoption ramp.`;
  }
  if (r.verdict === "pilot") {
    if (r.trustScore < PILOT_TRUST_THRESHOLD) {
      return `The math is positive (${usd(r.npv)} NPV), but at ${Math.round(r.trustScore)}% data trust people won't act on it yet — pilot with a small group and fix the data first.`;
    }
    return `It creates value (${usd(r.npv)} NPV) but takes ${pb} months to pay back, so prove adoption with a pilot before committing the full build.`;
  }
  // Don't build
  if (r.grossAnnualValue <= 0) {
    return "No value has been entered yet, so there is nothing to pay for the build — start with who saves time, earns more, or avoids loss.";
  }
  if (r.trustAdjustedAnnualValue <= 0) {
    return "At zero data trust nobody acts on the output, so every dollar of value is forfeited — fix trust before anything else.";
  }
  if (r.breakEvenAdoptionPct !== null && r.breakEvenAdoptionPct > 100) {
    return `Even with every user on board it loses ${usd(-r.npv)} in today's money — shrink the build or find a bigger problem to solve.`;
  }
  if (r.breakEvenAdoptionPct !== null) {
    return `It loses ${usd(-r.npv)} in today's money at this adoption; it only breaks even if ${Math.ceil(r.breakEvenAdoptionPct)}% of users are active by Year 3.`;
  }
  return `It loses ${usd(-r.npv)} in today's money over three years — the costs outrun the value.`;
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

export function computeResults(i: Inputs, scenario: Scenario = "base"): Results {
  const { valueFactor, trustShift } = SCENARIOS[scenario];
  const cf = cashFlows(i, { valueFactor, trustShift });
  const build = nonNeg(i.buildCost);

  const npvValue = npv(DISCOUNT_RATE, build, cf.yearlyNet);

  // Cumulative undiscounted cash position, month 0..36.
  const cumulative = [-build];
  for (const net of cf.monthlyNet) cumulative.push(cumulative[cumulative.length - 1] + net);

  const paybackMonths = paybackFromCumulative(cumulative);
  // If not paid back within 36 months, does it ever? Only if steady-state
  // monthly net (last month) is positive.
  const steadyNet = cf.monthlyNet[cf.monthlyNet.length - 1] ?? 0;
  const neverPaysBack = paybackMonths === null && steadyNet <= 0;

  const totalBenefit = cf.yearlyBenefit[0] + cf.yearlyBenefit[1] + cf.yearlyBenefit[2];
  const totalCost = build + cf.yearlyRunCost[0] + cf.yearlyRunCost[1] + cf.yearlyRunCost[2];
  const roiMultiple = totalCost > 0 ? totalBenefit / totalCost : null;

  const breakEvenAdoptionPct = breakEvenAdoption(i, { valueFactor, trustShift });

  const users = nonNeg(i.users);
  const decisions = users * nonNeg(i.decisionsPerUserMonth) * 12;
  const valuePerDecision = decisions > 0 ? cf.adjusted / decisions : null;

  const verdict = verdictFor(npvValue, paybackMonths, cf.trust);

  const partial = {
    verdict,
    npv: npvValue,
    paybackMonths,
    trustScore: cf.trust,
    trustAdjustedAnnualValue: cf.adjusted,
    breakEvenAdoptionPct,
    grossAnnualValue: cf.gross,
  };

  return {
    trustScore: cf.trust,
    breakdown: cf.breakdown,
    grossAnnualValue: cf.gross,
    trustAdjustedAnnualValue: cf.adjusted,
    trustForfeit: cf.gross - cf.adjusted,
    yearlyNet: cf.yearlyNet,
    yearlyBenefit: cf.yearlyBenefit,
    yearlyRunCost: cf.yearlyRunCost,
    npv: npvValue,
    cumulative,
    paybackMonths,
    neverPaysBack,
    roiMultiple,
    breakEvenAdoptionPct,
    valuePerDecision,
    verdict,
    verdictReason: explainVerdict(partial),
  };
}

// ---------------------------------------------------------------------------
// Sensitivity (tornado)
// ---------------------------------------------------------------------------

export interface SensitivityRow {
  key: "adoption" | "trust" | "attribution" | "buildCost";
  label: string;
  /** NPV when the driver moves −25%. */
  low: number;
  /** NPV when the driver moves +25%. */
  high: number;
}

export const SENSITIVITY_SWING = 0.25;

/**
 * NPV when each driver moves ±25%, holding everything else (including the
 * selected scenario) constant. Adoption and trust are capped at 100%;
 * attribution is capped at 100%.
 */
export function sensitivity(i: Inputs, scenario: Scenario = "base"): SensitivityRow[] {
  const { valueFactor, trustShift } = SCENARIOS[scenario];
  const base = { valueFactor, trustShift };
  const sw = SENSITIVITY_SWING;

  const withTrust = (factor: number): Inputs => ({
    ...i,
    trustFreshness: clamp(i.trustFreshness * factor, 0, 100),
    trustQuality: clamp(i.trustQuality * factor, 0, 100),
    trustLineage: clamp(i.trustLineage * factor, 0, 100),
    trustOwnership: clamp(i.trustOwnership * factor, 0, 100),
  });

  const rows: SensitivityRow[] = [
    {
      key: "adoption",
      label: "Adoption",
      low: npvFor(i, { ...base, adoptionFactor: 1 - sw }),
      high: npvFor(i, { ...base, adoptionFactor: 1 + sw }),
    },
    {
      key: "trust",
      label: "Data trust",
      low: npvFor(withTrust(1 - sw), base),
      high: npvFor(withTrust(1 + sw), base),
    },
    {
      key: "attribution",
      label: "Revenue attribution",
      low: npvFor({ ...i, revenueAttributionPct: clamp(i.revenueAttributionPct * (1 - sw), 0, 100) }, base),
      high: npvFor({ ...i, revenueAttributionPct: clamp(i.revenueAttributionPct * (1 + sw), 0, 100) }, base),
    },
    {
      key: "buildCost",
      label: "Build cost",
      // Note: for cost, "−25%" (cheaper) raises NPV. We keep low/high as the
      // driver's direction so the chart can label it honestly.
      low: npvFor({ ...i, buildCost: nonNeg(i.buildCost) * (1 - sw) }, base),
      high: npvFor({ ...i, buildCost: nonNeg(i.buildCost) * (1 + sw) }, base),
    },
  ];

  // Widest swing first, like a classic tornado.
  return rows.sort((a, b) => Math.abs(b.high - b.low) - Math.abs(a.high - a.low));
}
