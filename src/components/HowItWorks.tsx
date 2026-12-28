import type { ReactNode } from "react";
import { fmtMoney, fmtPct } from "../format";
import { BUILD_PAYBACK_MONTHS, DISCOUNT_RATE, PILOT_TRUST_THRESHOLD, SCENARIOS, type Inputs, type Results, type Scenario } from "../model";

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="relative pl-10">
      <span aria-hidden className="absolute left-0 top-0 flex h-7 w-7 items-center justify-center rounded-full bg-teal-50 text-sm font-semibold text-teal-700 ring-1 ring-teal-200">
        {n}
      </span>
      <h3 className="font-semibold text-navy-900">{title}</h3>
      <div className="mt-1.5 space-y-2 text-sm leading-relaxed text-slate-600">{children}</div>
    </li>
  );
}

function Formula({ children }: { children: ReactNode }) {
  return <p className="overflow-x-auto rounded-lg bg-slate-50 px-3 py-2 font-mono text-[12.5px] text-navy-800 ring-1 ring-slate-200">{children}</p>;
}

/** Transparent, live walk-through of every formula, using the current numbers. */
export function HowItWorks({ i, r, scenario }: { i: Inputs; r: Results; scenario: Scenario }) {
  const sc = SCENARIOS[scenario];
  const b = r.breakdown;
  return (
    <section id="how" aria-labelledby="how-heading" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8">
      <h2 id="how-heading" className="text-xl font-semibold tracking-tight text-navy-900">
        How this works
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
        Every number above comes from six steps. The formulas below are filled in live with your inputs
        {scenario !== "base" && (
          <>
            {" "}
            and the <strong>{sc.label}</strong> scenario (value ×{sc.valueFactor}, trust {sc.trustShift > 0 ? "+" : ""}
            {sc.trustShift})
          </>
        )}
        . The full model is one commented file, <code className="rounded bg-slate-100 px-1">model.ts</code>, with unit tests.
      </p>

      <ol className="mt-6 space-y-7">
        <Step n={1} title="Value per year at full adoption">
          <Formula>
            Productivity = users × hours saved / month × 12 × hourly cost = {i.users.toLocaleString("en-US")} × {i.hoursSavedPerUserMonth} × 12 × ${i.loadedHourlyCost} ={" "}
            {fmtMoney(b.productivity)}
          </Formula>
          <Formula>
            Revenue = incremental revenue × attribution = {fmtMoney(i.annualRevenue * sc.valueFactor)} × {fmtPct(i.revenueAttributionPct)} = {fmtMoney(b.revenue)}
          </Formula>
          <Formula>
            Gross value = productivity + revenue + risk avoided + cost avoided = {fmtMoney(b.productivity)} + {fmtMoney(b.revenue)} + {fmtMoney(b.risk)} +{" "}
            {fmtMoney(b.costAvoided)} = <strong>{fmtMoney(r.grossAnnualValue)}</strong>
          </Formula>
          <p>Risk avoided is entered as one expected-value number (probability × impact). Value is entered as if every named user were active; adoption is applied in step 3.</p>
        </Step>

        <Step n={2} title="Trust haircut">
          <Formula>
            Trust = average(freshness, quality, lineage, ownership) = {Math.round(r.trustScore)}% → trust-adjusted value = {fmtMoney(r.grossAnnualValue)} × {Math.round(r.trustScore)}% ={" "}
            <strong>{fmtMoney(r.trustAdjustedAnnualValue)}</strong>
          </Formula>
          <p>Nobody acts on data they don't trust, so untrusted value is value you never collect. Here that's {fmtMoney(r.trustForfeit)} a year.</p>
        </Step>

        <Step n={3} title="Adoption ramp and time to first value">
          <p>
            Benefits start after {i.timeToValueMonths} month{i.timeToValueMonths === 1 ? "" : "s"} and scale with the share of users active each year ({i.adoptionY1}% → {i.adoptionY2}% →{" "}
            {i.adoptionY3}%). Run cost starts at go-live too; the build cost funds the build period. All value streams scale with adoption, because you can't retire the old report until
            people have moved.
          </p>
          <Formula>
            Monthly benefit = trust-adjusted value × adoption that year ÷ 12 · Monthly net = benefit − run cost ÷ 12
          </Formula>
        </Step>

        <Step n={4} title="3-year NPV">
          <Formula>
            NPV = −build + Y1/(1.08) + Y2/(1.08)² + Y3/(1.08)³ = −{fmtMoney(i.buildCost)} + {fmtMoney(r.yearlyNet[0])}/1.08 + {fmtMoney(r.yearlyNet[1])}/1.166 +{" "}
            {fmtMoney(r.yearlyNet[2])}/1.260 = <strong>{fmtMoney(r.npv)}</strong>
          </Formula>
          <p>Discount rate {DISCOUNT_RATE * 100}%, a common hurdle rate for internal investments. Year cash flows exclude the build cost, which is spent up front.</p>
        </Step>

        <Step n={5} title="Payback, ROI and break-even adoption">
          <p>
            <strong>Payback</strong> is the month the cumulative (undiscounted) cash line crosses zero, interpolated within the month. <strong>ROI multiple</strong> is 3-year
            benefits ÷ 3-year cost (build + run). <strong>Break-even adoption</strong> is the Year-3 share of users needed for NPV = 0, keeping the shape of your ramp. Because NPV is
            linear in adoption, it's solved exactly: (build + PV of run cost) ÷ PV of benefits at your ramp × Year-3 adoption.
          </p>
        </Step>

        <Step n={6} title="Verdict">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>Build</strong>: NPV &gt; 0 and payback under {BUILD_PAYBACK_MONTHS} months.
            </li>
            <li>
              <strong>Pilot first</strong>: NPV &gt; 0 but payback {BUILD_PAYBACK_MONTHS}–36 months, or trust below {PILOT_TRUST_THRESHOLD}%.
            </li>
            <li>
              <strong>Don't build</strong>: NPV ≤ 0.
            </li>
          </ul>
          <p>
            Scenarios scale every value stream (×0.6 / ×1.0 / ×1.4) and shift trust (−10 / 0 / +10, capped 0–100). Sensitivity moves one driver ±25% at a time within the
            selected scenario; adoption, trust and attribution are capped at 100%.
          </p>
        </Step>
      </ol>

      <p className="mt-7 border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-500">
        "Decisions per user per month" doesn't change the NPV (that would double count the value you've already entered). It's used to show value per decision, a useful sanity
        check: if a single decision looks worth far more than anyone would believe, an assumption is probably too rich.
      </p>
    </section>
  );
}
