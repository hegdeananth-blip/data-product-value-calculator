import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, Field, LogSliderField, SliderField } from "./components/Fields";
import { CashFlowChart, Tornado } from "./components/Charts";
import { HowItWorks } from "./components/HowItWorks";
import { ResultsPanel, VerdictBadge, useAnimatedNumber } from "./components/Results";
import { fmtMoney, fmtMoneyFull, fmtMultiple, fmtPayback, fmtPct } from "./format";
import { computeResults, sensitivity, SCENARIOS, type Inputs, type Results, type Scenario } from "./model";
import { DEFAULT_PRESET, PRESETS } from "./presets";
import { decodeState, encodeState } from "./url";
import { SITE } from "./site";
import { track } from "./analytics";

const sameInputs = (a: Inputs, b: Inputs) => (Object.keys(a) as (keyof Inputs)[]).every((k) => Math.abs(a[k] - b[k]) < 1e-9);

function readInitialState() {
  if (typeof window === "undefined") return { inputs: DEFAULT_PRESET.inputs, scenario: "base" as Scenario };
  // A link can name a preset (?p=fraud) on its own, or override any field on top of it.
  const named = PRESETS.find((p) => p.id === new URLSearchParams(window.location.search).get("p"));
  const { inputs, scenario } = decodeState(window.location.search, (named ?? DEFAULT_PRESET).inputs);
  return { inputs, scenario };
}

function shareUrl(inputs: Inputs, scenario: Scenario, presetId: string | null): string {
  const q = encodeState(inputs, scenario, presetId);
  let base = SITE.canonicalUrl;
  try {
    // Prefer the page's own address when it's a normal http(s) page.
    if (window.location.protocol.startsWith("http")) base = window.location.origin + window.location.pathname;
  } catch {
    /* sandboxed preview: fall back to the canonical URL */
  }
  return `${base}?${q}`;
}

export function buildSummary(name: string, i: Inputs, r: Results, scenario: Scenario, url: string): string {
  const sc = SCENARIOS[scenario].label;
  const verdict = r.verdict === "build" ? "BUILD" : r.verdict === "pilot" ? "PILOT FIRST" : "DON'T BUILD";
  const be = r.breakEvenAdoptionPct === null ? "not reachable" : r.breakEvenAdoptionPct > 100 ? ">100% (unreachable)" : fmtPct(Math.ceil(r.breakEvenAdoptionPct));
  const value: string[] = [];
  if (i.hoursSavedPerUserMonth > 0) value.push(`${i.hoursSavedPerUserMonth} hrs saved/user/month at $${i.loadedHourlyCost}/hr`);
  if (i.annualRevenue > 0) value.push(`${fmtMoney(i.annualRevenue)} revenue at ${fmtPct(i.revenueAttributionPct)} attribution`);
  if (i.annualRiskAvoided > 0) value.push(`${fmtMoney(i.annualRiskAvoided)} risk avoided`);
  if (i.annualCostAvoided > 0) value.push(`${fmtMoney(i.annualCostAvoided)} cost avoided`);
  return [
    `Price It Before You Build It: ${name} (${sc} scenario)`,
    ``,
    `Verdict: ${verdict}. ${r.verdictReason}`,
    ``,
    `• 3-year NPV at 8%: ${fmtMoney(r.npv)}`,
    `• Payback: ${fmtPayback(r.paybackMonths, r.neverPaysBack)}`,
    `• ROI multiple: ${fmtMultiple(r.roiMultiple)}`,
    `• Break-even adoption: ${be}`,
    `• Value per year: ${fmtMoney(r.grossAnnualValue)} gross, ${fmtMoney(r.trustAdjustedAnnualValue)} at ${Math.round(r.trustScore)}% data trust`,
    ``,
    `Assumptions: ${i.users.toLocaleString("en-US")} users (adoption ${i.adoptionY1}% → ${i.adoptionY2}% → ${i.adoptionY3}%); ${value.join("; ") || "no value entered"}. Build ${fmtMoney(
      i.buildCost,
    )}, run ${fmtMoney(i.annualRunCost)}/yr, first value in ${i.timeToValueMonths} months.`,
    ``,
    `Run your own: ${url}`,
  ].join("\n");
}

function buildCsv(name: string, i: Inputs, r: Results, scenario: Scenario): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows: (string | number)[][] = [
    ["Price It Before You Build It: The Data Product Value Calculator"],
    ["Scenario", `${name} (${SCENARIOS[scenario].label})`],
    [],
    ["INPUTS", "Value"],
    ["Users", i.users],
    ["Decisions per user per month", i.decisionsPerUserMonth],
    ["Adoption Year 1 (%)", i.adoptionY1],
    ["Adoption Year 2 (%)", i.adoptionY2],
    ["Adoption Year 3 (%)", i.adoptionY3],
    ["Hours saved per user per month", i.hoursSavedPerUserMonth],
    ["Loaded hourly cost ($)", i.loadedHourlyCost],
    ["Incremental annual revenue ($)", i.annualRevenue],
    ["Revenue attribution confidence (%)", i.revenueAttributionPct],
    ["Expected annual loss avoided ($)", i.annualRiskAvoided],
    ["Annual cost avoided ($)", i.annualCostAvoided],
    ["Trust: freshness", i.trustFreshness],
    ["Trust: quality", i.trustQuality],
    ["Trust: lineage", i.trustLineage],
    ["Trust: ownership", i.trustOwnership],
    ["One-time build cost ($)", i.buildCost],
    ["Annual run cost ($)", i.annualRunCost],
    ["Time to first value (months)", i.timeToValueMonths],
    [],
    ["RESULTS", "Value"],
    ["Verdict", r.verdict === "build" ? "Build" : r.verdict === "pilot" ? "Pilot first" : "Don't build"],
    ["Why", r.verdictReason],
    ["Trust score applied (%)", Math.round(r.trustScore * 10) / 10],
    ["Gross annual value at full adoption ($)", Math.round(r.grossAnnualValue)],
    ["Trust-adjusted annual value ($)", Math.round(r.trustAdjustedAnnualValue)],
    ["Annual value forfeited to low trust ($)", Math.round(r.trustForfeit)],
    ["Year 1 net cash flow ($)", Math.round(r.yearlyNet[0])],
    ["Year 2 net cash flow ($)", Math.round(r.yearlyNet[1])],
    ["Year 3 net cash flow ($)", Math.round(r.yearlyNet[2])],
    ["3-year NPV at 8% ($)", Math.round(r.npv)],
    ["Payback", fmtPayback(r.paybackMonths, r.neverPaysBack)],
    ["ROI multiple", r.roiMultiple === null ? "n/a" : r.roiMultiple.toFixed(2)],
    ["Break-even adoption (% of users, Year 3)", r.breakEvenAdoptionPct === null ? "n/a" : r.breakEvenAdoptionPct.toFixed(1)],
    [],
    ["MONTH", "Cumulative cash position ($)"],
    ...r.cumulative.map((v, m) => [m, Math.round(v)]),
  ];
  return rows.map((row) => row.map(esc).join(",")).join("\n");
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for browsers or sandboxes without the async clipboard API.
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

export default function App() {
  const initial = useMemo(readInitialState, []);
  const [inputs, setInputs] = useState<Inputs>(initial.inputs);
  const [scenario, setScenario] = useState<Scenario>(initial.scenario);
  const [toast, setToast] = useState<string | null>(null);

  const activePreset = useMemo(() => PRESETS.find((p) => sameInputs(p.inputs, inputs)) ?? null, [inputs]);
  const name = activePreset?.name ?? "Custom scenario";

  const results = useMemo(() => computeResults(inputs, scenario), [inputs, scenario]);
  const sens = useMemo(() => sensitivity(inputs, scenario), [inputs, scenario]);

  const set = useCallback(<K extends keyof Inputs>(k: K) => (v: number) => setInputs((prev) => ({ ...prev, [k]: v })), []);

  // Keep the address bar in sync so any moment is a shareable link.
  useEffect(() => {
    try {
      window.history.replaceState(null, "", `?${encodeState(inputs, scenario, activePreset?.id ?? null)}`);
    } catch {
      /* sandboxed iframes may block history; sharing still works via the button */
    }
  }, [inputs, scenario, activePreset]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2400);
    return () => clearTimeout(t);
  }, [toast]);

  const url = shareUrl(inputs, scenario, activePreset?.id ?? null);

  const onCopySummary = async () => {
    track("copy-summary");
    setToast((await copyText(buildSummary(name, inputs, results, scenario, url))) ? "Summary copied. Paste it into LinkedIn or Slack." : "Couldn't copy. Your browser blocked it.");
  };
  const onCopyLink = async () => {
    track("copy-link");
    setToast((await copyText(url)) ? "Link copied. It reproduces this exact scenario." : "Couldn't copy. Your browser blocked it.");
  };
  const onCsv = () => {
    track("download-csv");
    const blob = new Blob([buildCsv(name, inputs, results, scenario)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `data-product-value-${(activePreset?.id ?? "custom")}-${scenario}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    setToast("CSV downloaded.");
  };

  const trust = (inputs.trustFreshness + inputs.trustQuality + inputs.trustLineage + inputs.trustOwnership) / 4;
  const npvMobile = useAnimatedNumber(results.npv);

  return (
    <div className="min-h-screen pb-24 lg:pb-0">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-navy-900 focus:shadow">
        Skip to calculator
      </a>

      {/* Header */}
      <header className="bg-navy-900 text-white">
        <div className="mx-auto max-w-7xl px-4 pb-10 pt-8 sm:px-6 sm:pb-14 sm:pt-12 lg:px-8">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-teal-300">The Data Product Value Calculator</p>
          <h1 className="mt-3 max-w-3xl text-3xl font-bold leading-tight tracking-tight sm:text-5xl">Price it before you build it.</h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">Most data products fail before they're built — nobody priced the value.</p>
          <p className="mt-5 text-sm text-slate-400">
            Built by{" "}
            {SITE.homepageUrl ? (
              <a href={SITE.homepageUrl} onClick={() => track("homepage-click")} className="font-medium text-white underline decoration-teal-400/60 underline-offset-4 hover:decoration-teal-300" rel="me noopener">
                Ananth Hegde
              </a>
            ) : (
              <span className="font-medium text-white">Ananth Hegde</span>
            )}
            , Head of Data Products.
          </p>
          {(SITE.homepageUrl || SITE.linkedinUrl) && (
            <div className="mt-3 flex flex-wrap gap-2 text-sm">
              {SITE.homepageUrl && (
                <a
                  href={SITE.homepageUrl}
                  onClick={() => track("homepage-click")}
                  rel="me noopener"
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 font-medium text-white ring-1 ring-white/15 transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-400"
                >
                  About Ananth <span aria-hidden>→</span>
                </a>
              )}
              {SITE.linkedinUrl && (
                <a
                  href={SITE.linkedinUrl}
                  onClick={() => track("linkedin-profile-click")}
                  rel="me noopener"
                  target="_blank"
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 font-medium text-white ring-1 ring-white/15 transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-400"
                >
                  LinkedIn <span aria-hidden>↗</span>
                </a>
              )}
            </div>
          )}
        </div>
      </header>

      <main id="main" className="mx-auto -mt-6 max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Presets */}
        <section aria-labelledby="presets-heading" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="presets-heading" className="text-sm font-semibold text-navy-900">
              Start from an example
            </h2>
            <p className="text-xs text-slate-500" aria-live="polite">
              {activePreset ? (
                <>
                  Showing <span className="font-medium text-slate-700">{activePreset.name}</span>
                </>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700">Custom</span>
              )}
            </p>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {PRESETS.map((p) => {
              const active = activePreset?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setInputs(p.inputs)}
                  className={`rounded-xl border p-3 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500 ${
                    active ? "border-teal-500 bg-teal-50/60 ring-1 ring-teal-500" : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <span className="block text-sm font-semibold text-navy-900">{p.name}</span>
                  <span className="mt-1 block text-xs leading-snug text-slate-500">{p.description}</span>
                </button>
              );
            })}
          </div>
        </section>

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start">
          {/* Inputs */}
          <div className="space-y-6">
            <Card step={1} title="Who uses it" subtitle="Value only shows up when people use the product.">
              <LogSliderField label="Active users" value={inputs.users} onChange={set("users")} min={10} max={50_000} helper="Everyone who could use it once it's fully rolled out." />
              <Field
                label="Decisions or actions per user per month"
                value={inputs.decisionsPerUserMonth}
                onChange={set("decisionsPerUserMonth")}
                max={100_000}
                helper="E.g. 20 client calls prepared, 400 alerts triaged. Used for value per decision, not added to value."
              />
              <fieldset>
                <legend className="text-sm font-medium text-slate-700">Adoption ramp: share of users active</legend>
                <div className="mt-3 grid gap-4 sm:grid-cols-3">
                  <SliderField label="Year 1" value={inputs.adoptionY1} onChange={set("adoptionY1")} min={0} max={100} suffix="%" />
                  <SliderField label="Year 2" value={inputs.adoptionY2} onChange={set("adoptionY2")} min={0} max={100} suffix="%" />
                  <SliderField label="Year 3" value={inputs.adoptionY3} onChange={set("adoptionY3")} min={0} max={100} suffix="%" />
                </div>
              </fieldset>
            </Card>

            <Card step={2} title="Value per year" subtitle="Fill in any that apply, as if every user were active. Leave the rest at zero.">
              <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200/70">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Productivity</p>
                <div className="space-y-4">
                  <Field label="Hours saved per user per month" value={inputs.hoursSavedPerUserMonth} onChange={set("hoursSavedPerUserMonth")} max={200} suffix="hrs" helper="E.g. 2 hours a month no longer spent pulling numbers for client meetings." />
                  <Field label="Loaded hourly cost" value={inputs.loadedHourlyCost} onChange={set("loadedHourlyCost")} max={2000} prefix="$" suffix="/hr" helper="Salary plus benefits and overhead. $75 is a common default." />
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200/70">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Revenue and growth</p>
                <div className="space-y-4">
                  <Field label="Incremental annual revenue" value={inputs.annualRevenue} onChange={set("annualRevenue")} max={1e11} prefix="$" helper="E.g. $2M from better cross-sell targeting. Type 2M or 750K." />
                  <SliderField label="Attribution confidence" value={inputs.revenueAttributionPct} onChange={set("revenueAttributionPct")} min={0} max={100} suffix="%" helper="How much of that revenue is really caused by the product, not the sales team or the market." />
                </div>
              </div>
              <Field label="Risk avoided (expected annual loss)" value={inputs.annualRiskAvoided} onChange={set("annualRiskAvoided")} max={1e11} prefix="$" helper="Probability × impact as one number. E.g. a 10% chance of a $20M loss = $2M." />
              <Field label="Cost avoided (annual spend retired)" value={inputs.annualCostAvoided} onChange={set("annualCostAvoided")} max={1e11} prefix="$" helper="Reports, vendor licences and manual processes you can switch off." />
            </Card>

            <Card step={3} title="Trust haircut" subtitle="Nobody acts on data they don't trust. Value is multiplied by trust ÷ 100.">
              <div className="flex items-center justify-between rounded-xl bg-navy-900 px-4 py-3 text-white">
                <span className="text-sm text-slate-300">Data trust score</span>
                <span className="text-2xl font-bold tabular-nums">{Math.round(trust)}</span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <SliderField label="Freshness" value={inputs.trustFreshness} onChange={set("trustFreshness")} min={0} max={100} helper="Is it up to date when people need it?" />
                <SliderField label="Quality" value={inputs.trustQuality} onChange={set("trustQuality")} min={0} max={100} helper="Is it complete and correct?" />
                <SliderField label="Lineage" value={inputs.trustLineage} onChange={set("trustLineage")} min={0} max={100} helper="Can people see where it came from?" />
                <SliderField label="Ownership" value={inputs.trustOwnership} onChange={set("trustOwnership")} min={0} max={100} helper="Is someone accountable when it breaks?" />
              </div>
              {results.trustForfeit > 0 && (
                <p className="rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900 ring-1 ring-amber-200">
                  At {Math.round(results.trustScore)}% trust, you forfeit <strong>{fmtMoney(results.trustForfeit)}</strong> of value a year ({fmtMoneyFull(results.trustForfeit)}).
                </p>
              )}
            </Card>

            <Card step={4} title="Cost" subtitle="What it takes to build and keep running.">
              <Field label="One-time build cost" value={inputs.buildCost} onChange={set("buildCost")} max={1e11} prefix="$" helper="People, vendors and platform work to get to first value." />
              <Field label="Annual run cost" value={inputs.annualRunCost} onChange={set("annualRunCost")} max={1e11} prefix="$" helper="Platform, support team and governance once it's live." />
              <SliderField label="Time to first value" value={inputs.timeToValueMonths} onChange={set("timeToValueMonths")} min={0} max={36} suffix="mo" helper="Months before anyone gets value. Delays benefits and run cost." />
            </Card>
          </div>

          {/* Results */}
          <aside id="results" className="scroll-mt-4 space-y-4 lg:sticky lg:top-4">
            <ResultsPanel r={results} scenario={scenario} onScenario={setScenario} />
            <div className="no-print grid grid-cols-3 gap-2">
              <button type="button" onClick={onCopySummary} className="rounded-lg bg-teal-600 px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500">
                Copy summary
              </button>
              <button type="button" onClick={onCopyLink} className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-navy-900 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500">
                Copy link
              </button>
              <button type="button" onClick={onCsv} className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-navy-900 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500">
                Download CSV
              </button>
            </div>
          </aside>
        </div>

        {/* Charts */}
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <section aria-labelledby="cf-heading" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="cf-heading" className="text-lg font-semibold tracking-tight text-navy-900">
                Cumulative cash flow
              </h2>
              <p className="text-sm text-slate-500">
                Payback: <span className="font-semibold text-navy-900">{fmtPayback(results.paybackMonths, results.neverPaysBack)}</span>
              </p>
            </div>
            <p className="mt-1 text-sm text-slate-500">Undiscounted, month by month over 36 months, after the build cost.</p>
            <div className="mt-4">
              <CashFlowChart cumulative={results.cumulative} paybackMonths={results.paybackMonths} />
            </div>
          </section>
          <section aria-labelledby="sens-heading" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 id="sens-heading" className="text-lg font-semibold tracking-tight text-navy-900">
              What moves the answer
            </h2>
            <p className="mb-4 mt-1 text-sm text-slate-500">Argue about the assumptions at the top of this list first.</p>
            <Tornado rows={sens} baseNpv={results.npv} />
          </section>
        </div>

        <div className="mt-6">
          <HowItWorks i={inputs} r={results} scenario={scenario} />
        </div>
      </main>

      <footer className="mx-auto mt-10 max-w-7xl px-4 pb-10 sm:px-6 lg:px-8">
        <div className="border-t border-slate-200 pt-6 text-sm text-slate-500 sm:flex sm:items-center sm:justify-between">
          <p className="max-w-2xl text-slate-600">
            <strong className="font-semibold text-navy-900">Estimates, not promises.</strong> The point is to argue about assumptions before you spend, not after.
          </p>
          <p className="mt-3 sm:mt-0">
            Your inputs never leave your browser. Only anonymous visit counts are kept: no cookies, nothing that identifies you.
            {SITE.homepageUrl && (
              <>
                {" "}
                <a href={SITE.homepageUrl} onClick={() => track("homepage-click")} className="font-medium text-teal-700 underline underline-offset-4 hover:text-teal-600" rel="me noopener">
                  About the author
                </a>
                {SITE.repoUrl ? " ·" : ""}
              </>
            )}
            {SITE.repoUrl && (
              <>
                {" "}
                <a href={SITE.repoUrl} onClick={() => track("github-click")} className="font-medium text-teal-700 underline underline-offset-4 hover:text-teal-600" target="_blank" rel="noopener">
                  Open source (MIT)
                </a>
              </>
            )}
          </p>
        </div>
      </footer>

      {/* Mobile results bar */}
      <div className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-navy-900/95 px-4 py-3 text-white shadow-[0_-8px_24px_rgb(11_31_58/0.25)] backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wide text-slate-400">3-yr NPV · {SCENARIOS[scenario].label}</p>
            <p className={`text-xl font-bold tabular-nums ${results.npv < 0 ? "text-rose-300" : "text-white"}`}>{fmtMoney(npvMobile)}</p>
          </div>
          <div className="flex items-center gap-2">
            <VerdictBadge verdict={results.verdict} size="sm" />
            <a href="#results" className="rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-white ring-1 ring-white/15 hover:bg-white/15">
              Details
            </a>
          </div>
        </div>
      </div>

      {/* Toast */}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 lg:bottom-6">
        {toast && <p className="pointer-events-auto rounded-lg bg-navy-900 px-4 py-2.5 text-sm text-white shadow-lg ring-1 ring-white/10">{toast}</p>}
      </div>
    </div>
  );
}
