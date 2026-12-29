import { describe, expect, test } from "vitest";
import {
  BUILD_PAYBACK_MONTHS,
  breakEvenAdoption,
  computeResults,
  npv,
  npvFor,
  paybackFromCumulative,
  sensitivity,
  trustScore,
  valueBreakdown,
  verdictFor,
  type Inputs,
} from "./model";
import { PRESETS } from "./presets";

/** A clean, easy-to-reason-about baseline: $1.2M/yr cost avoided, full adoption, full trust. */
const base: Inputs = {
  users: 100,
  decisionsPerUserMonth: 10,
  adoptionY1: 100,
  adoptionY2: 100,
  adoptionY3: 100,
  hoursSavedPerUserMonth: 0,
  loadedHourlyCost: 75,
  annualRevenue: 0,
  revenueAttributionPct: 50,
  annualRiskAvoided: 0,
  annualCostAvoided: 1_200_000,
  trustFreshness: 100,
  trustQuality: 100,
  trustLineage: 100,
  trustOwnership: 100,
  buildCost: 1_000_000,
  annualRunCost: 0,
  timeToValueMonths: 0,
};

const with_ = (patch: Partial<Inputs>): Inputs => ({ ...base, ...patch });

describe("value streams", () => {
  test("productivity = users × hours × 12 × rate", () => {
    const b = valueBreakdown(with_({ users: 1000, hoursSavedPerUserMonth: 2, loadedHourlyCost: 75 }));
    expect(b.productivity).toBe(1000 * 2 * 12 * 75); // $1.8M
  });

  test("revenue is discounted by attribution confidence", () => {
    const b = valueBreakdown(with_({ annualRevenue: 4_000_000, revenueAttributionPct: 25 }));
    expect(b.revenue).toBe(1_000_000);
  });

  test("trust score is the average of four sub-scores", () => {
    expect(trustScore(with_({ trustFreshness: 100, trustQuality: 80, trustLineage: 60, trustOwnership: 40 }))).toBe(70);
  });

  test("trust haircut: at 60% trust you forfeit 40% of gross value", () => {
    const r = computeResults(with_({ trustFreshness: 60, trustQuality: 60, trustLineage: 60, trustOwnership: 60 }));
    expect(r.grossAnnualValue).toBe(1_200_000);
    expect(r.trustAdjustedAnnualValue).toBeCloseTo(720_000, 6);
    expect(r.trustForfeit).toBeCloseTo(480_000, 6);
  });
});

describe("NPV", () => {
  test("generic NPV formula at 8%", () => {
    // −100 + 50/1.08 + 50/1.08² + 50/1.08³ = 28.855
    expect(npv(0.08, 100, [50, 50, 50])).toBeCloseTo(28.855, 3);
  });

  test("baseline: $1.2M/yr for 3 years less $1M build", () => {
    const r = computeResults(base);
    const expected = -1_000_000 + 1_200_000 / 1.08 + 1_200_000 / 1.08 ** 2 + 1_200_000 / 1.08 ** 3;
    expect(r.npv).toBeCloseTo(expected, 4); // ≈ $2.09M
    expect(r.yearlyNet).toEqual([1_200_000, 1_200_000, 1_200_000].map((v) => expect.closeTo(v, 6)));
  });

  test("run cost reduces yearly net", () => {
    const r = computeResults(with_({ annualRunCost: 200_000 }));
    expect(r.yearlyNet[0]).toBeCloseTo(1_000_000, 6);
  });

  test("time to first value delays Year 1 benefits (and run cost) proportionally", () => {
    const r = computeResults(with_({ timeToValueMonths: 6, annualRunCost: 120_000 }));
    expect(r.yearlyBenefit[0]).toBeCloseTo(600_000, 6); // half of Year 1 is live
    expect(r.yearlyRunCost[0]).toBeCloseTo(60_000, 6);
    expect(r.yearlyBenefit[1]).toBeCloseTo(1_200_000, 6); // Year 2 unaffected
  });

  test("adoption ramp weights each year", () => {
    const r = computeResults(with_({ adoptionY1: 40, adoptionY2: 75, adoptionY3: 100 }));
    expect(r.yearlyBenefit.map((x) => Math.round(x))).toEqual([480_000, 900_000, 1_200_000]);
  });

  test("scenarios change only value and trust: costs, adoption and timing stay as entered", () => {
    const i = with_({ annualRunCost: 300_000, timeToValueMonths: 4, adoptionY1: 50 });
    const runs = (["conservative", "base", "optimistic"] as const).map((s) => computeResults(i, s));
    for (const r of runs) {
      expect(r.cumulative[0]).toBe(-1_000_000); // build cost unchanged
      r.yearlyRunCost.forEach((c, k) => expect(c).toBeCloseTo(runs[1].yearlyRunCost[k], 6)); // run cost unchanged
    }
    expect(runs[0].grossAnnualValue).toBeCloseTo(runs[1].grossAnnualValue * 0.6, 6);
    expect(runs[2].grossAnnualValue).toBeCloseTo(runs[1].grossAnnualValue * 1.4, 6);
    expect(runs[0].npv).toBeLessThan(runs[1].npv);
    expect(runs[2].npv).toBeGreaterThan(runs[1].npv);
  });

  test("scenario lens scales value ×0.6 / ×1.4 and shifts trust ±10, capped", () => {
    const t70 = with_({ trustFreshness: 70, trustQuality: 70, trustLineage: 70, trustOwnership: 70 });
    const cons = computeResults(t70, "conservative");
    const opt = computeResults(t70, "optimistic");
    expect(cons.grossAnnualValue).toBeCloseTo(720_000, 6);
    expect(cons.trustScore).toBe(60);
    expect(opt.grossAnnualValue).toBeCloseTo(1_680_000, 6);
    expect(opt.trustScore).toBe(80);
    expect(computeResults(base, "optimistic").trustScore).toBe(100); // capped at 100
  });
});

describe("payback", () => {
  test("interpolates inside the month", () => {
    // build $1M, $100K/month → exactly 10 months
    const r = computeResults(base);
    expect(r.paybackMonths).toBeCloseTo(10, 6);
  });

  test("time to value pushes payback out by the same number of months", () => {
    const r = computeResults(with_({ timeToValueMonths: 6 }));
    expect(r.paybackMonths).toBeCloseTo(16, 6);
  });

  test("no build cost and positive value → payback at month 0", () => {
    expect(computeResults(with_({ buildCost: 0 })).paybackMonths).toBe(0);
  });

  test("beyond 36 months is null but not 'never' when steady state is positive", () => {
    const r = computeResults(with_({ buildCost: 5_000_000 })); // needs 50 months
    expect(r.paybackMonths).toBeNull();
    expect(r.neverPaysBack).toBe(false);
  });

  test("never pays back when run cost ≥ value", () => {
    const r = computeResults(with_({ annualRunCost: 1_500_000 }));
    expect(r.paybackMonths).toBeNull();
    expect(r.neverPaysBack).toBe(true);
  });

  test("helper handles empty and immediate cases", () => {
    expect(paybackFromCumulative([])).toBeNull();
    expect(paybackFromCumulative([0, 1])).toBe(0);
    expect(paybackFromCumulative([-10, -5, 5])).toBeCloseTo(1.5, 6);
  });
});

describe("ROI multiple", () => {
  test("3-year benefits ÷ 3-year cost", () => {
    const r = computeResults(with_({ annualRunCost: 200_000 }));
    // 3.6M / (1M + 0.6M) = 2.25
    expect(r.roiMultiple).toBeCloseTo(2.25, 6);
  });

  test("null when there is no cost at all", () => {
    expect(computeResults(with_({ buildCost: 0 })).roiMultiple).toBeNull();
  });
});

describe("break-even adoption", () => {
  test("NPV is zero at the reported adoption level", () => {
    const i = with_({ adoptionY1: 40, adoptionY2: 75, adoptionY3: 100, buildCost: 2_000_000, annualRunCost: 300_000 });
    const pct = breakEvenAdoption(i)!;
    expect(pct).toBeGreaterThan(0);
    // Scale the ramp to the break-even level (uncapped) and confirm NPV ≈ 0.
    const s = pct / 100;
    expect(Math.abs(npvFor(i, { adoptionFactor: s, capAdoption: false }))).toBeLessThan(1e-6);
  });

  test("above 100% means unreachable even with every user", () => {
    const pct = breakEvenAdoption(with_({ buildCost: 10_000_000 }))!;
    expect(pct).toBeGreaterThan(100);
  });

  test("null with zero value or zero adoption", () => {
    expect(breakEvenAdoption(with_({ annualCostAvoided: 0 }))).toBeNull();
    expect(breakEvenAdoption(with_({ adoptionY3: 0 }))).toBeNull();
  });
});

describe("verdict thresholds", () => {
  test("NPV ≤ 0 → Don't build", () => {
    expect(verdictFor(0, 5, 90)).toBe("dont-build");
    expect(verdictFor(-1, 5, 90)).toBe("dont-build");
  });

  test("NPV > 0 and payback < 18 → Build", () => {
    expect(verdictFor(1, 17.99, 50)).toBe("build");
  });

  test("payback exactly 18 → Pilot first (boundary)", () => {
    expect(verdictFor(1, BUILD_PAYBACK_MONTHS, 90)).toBe("pilot");
  });

  test("payback 18–36 → Pilot first", () => {
    expect(verdictFor(1, 30, 90)).toBe("pilot");
  });

  test("trust < 50 → Pilot first even with fast payback", () => {
    expect(verdictFor(1, 3, 49.9)).toBe("pilot");
  });

  test("end-to-end verdicts with plain-English reasons", () => {
    const build = computeResults(base);
    expect(build.verdict).toBe("build");
    expect(build.verdictReason).toMatch(/pays back in 10 months/);

    const pilot = computeResults(with_({ buildCost: 2_500_000 })); // 25-month payback
    expect(pilot.verdict).toBe("pilot");
    expect(pilot.verdictReason).toMatch(/25 months/);

    const dont = computeResults(with_({ buildCost: 5_000_000 }));
    expect(dont.verdict).toBe("dont-build");
  });
});

describe("edge cases", () => {
  test("zero users: productivity is zero and nothing breaks", () => {
    const r = computeResults(with_({ users: 0, hoursSavedPerUserMonth: 5, annualCostAvoided: 0 }));
    expect(r.grossAnnualValue).toBe(0);
    expect(r.verdict).toBe("dont-build");
    expect(r.valuePerDecision).toBeNull();
    expect(Number.isFinite(r.npv)).toBe(true);
  });

  test("zero value: Don't build with a helpful reason", () => {
    const r = computeResults(with_({ annualCostAvoided: 0 }));
    expect(r.verdict).toBe("dont-build");
    expect(r.breakEvenAdoptionPct).toBeNull();
    expect(r.verdictReason).toMatch(/No value/);
  });

  test("trust = 0 forfeits all value", () => {
    const r = computeResults(with_({ trustFreshness: 0, trustQuality: 0, trustLineage: 0, trustOwnership: 0 }));
    expect(r.trustAdjustedAnnualValue).toBe(0);
    expect(r.trustForfeit).toBe(1_200_000);
    expect(r.verdict).toBe("dont-build");
    expect(r.verdictReason).toMatch(/zero data trust/);
  });

  test("costs greater than value → Don't build and never pays back", () => {
    const r = computeResults(with_({ annualRunCost: 2_000_000 }));
    expect(r.npv).toBeLessThan(0);
    expect(r.neverPaysBack).toBe(true);
    expect(r.verdict).toBe("dont-build");
  });

  test("garbage inputs (NaN, negatives, out of range) are sanitised", () => {
    const r = computeResults(
      with_({ users: NaN, annualCostAvoided: -5, buildCost: -1, trustQuality: 500, timeToValueMonths: 999 }),
    );
    for (const v of [r.npv, r.grossAnnualValue, r.trustScore]) expect(Number.isFinite(v)).toBe(true);
    expect(r.trustScore).toBeLessThanOrEqual(100);
  });

  test("time to value ≥ 36 months means no benefit inside the horizon", () => {
    const r = computeResults(with_({ timeToValueMonths: 36 }));
    expect(r.yearlyBenefit.every((b) => b === 0)).toBe(true);
    expect(r.npv).toBeCloseTo(-1_000_000, 6);
  });
});

describe("sensitivity", () => {
  test("returns four drivers, widest swing first, build cost moves the right way", () => {
    const rows = sensitivity(PRESETS[0].inputs);
    expect(rows).toHaveLength(4);
    for (let k = 1; k < rows.length; k++) {
      expect(Math.abs(rows[k - 1].high - rows[k - 1].low)).toBeGreaterThanOrEqual(Math.abs(rows[k].high - rows[k].low));
    }
    const build = rows.find((r) => r.key === "buildCost")!;
    expect(build.low).toBeGreaterThan(build.high); // cheaper build → higher NPV
  });
});

describe("presets", () => {
  test("each preset lands on a sensible base-case verdict", () => {
    const v = Object.fromEntries(PRESETS.map((p) => [p.id, computeResults(p.inputs).verdict]));
    expect(v).toEqual({ banker: "build", fraud: "build", regulatory: "pilot", c360: "pilot" });
  });
});
