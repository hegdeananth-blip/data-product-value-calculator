import { clamp, type Inputs, type Scenario } from "./model";

/**
 * Shareable URLs: every input is encoded in short query params so a link
 * reproduces the exact scenario. Unknown or malformed params are ignored and
 * values are clamped to sane ranges, so a hand-edited link can't break the app.
 */
const KEYS: Record<keyof Inputs, { k: string; min: number; max: number }> = {
  users: { k: "u", min: 0, max: 50_000 },
  decisionsPerUserMonth: { k: "d", min: 0, max: 100_000 },
  adoptionY1: { k: "a1", min: 0, max: 100 },
  adoptionY2: { k: "a2", min: 0, max: 100 },
  adoptionY3: { k: "a3", min: 0, max: 100 },
  hoursSavedPerUserMonth: { k: "h", min: 0, max: 200 },
  loadedHourlyCost: { k: "hr", min: 0, max: 2_000 },
  annualRevenue: { k: "rev", min: 0, max: 1e11 },
  revenueAttributionPct: { k: "att", min: 0, max: 100 },
  annualRiskAvoided: { k: "risk", min: 0, max: 1e11 },
  annualCostAvoided: { k: "ca", min: 0, max: 1e11 },
  trustFreshness: { k: "tf", min: 0, max: 100 },
  trustQuality: { k: "tq", min: 0, max: 100 },
  trustLineage: { k: "tl", min: 0, max: 100 },
  trustOwnership: { k: "to", min: 0, max: 100 },
  buildCost: { k: "b", min: 0, max: 1e11 },
  annualRunCost: { k: "run", min: 0, max: 1e11 },
  timeToValueMonths: { k: "ttv", min: 0, max: 36 },
};

export const INPUT_LIMITS = KEYS;

export function encodeState(inputs: Inputs, scenario: Scenario, presetId: string | null): string {
  const p = new URLSearchParams();
  if (presetId) p.set("p", presetId);
  for (const [field, { k }] of Object.entries(KEYS) as [keyof Inputs, (typeof KEYS)[keyof Inputs]][]) {
    p.set(k, String(+inputs[field].toFixed(4)));
  }
  if (scenario !== "base") p.set("s", scenario);
  return p.toString();
}

export function decodeState(search: string, fallback: Inputs): { inputs: Inputs; scenario: Scenario; presetId: string | null; fromUrl: boolean } {
  const p = new URLSearchParams(search);
  const inputs = { ...fallback };
  let found = false;
  for (const [field, { k, min, max }] of Object.entries(KEYS) as [keyof Inputs, (typeof KEYS)[keyof Inputs]][]) {
    const raw = p.get(k);
    if (raw === null || raw.trim() === "") continue;
    const n = Number(raw);
    if (!Number.isFinite(n)) continue;
    inputs[field] = clamp(n, min, max);
    found = true;
  }
  const s = p.get("s");
  const scenario: Scenario = s === "conservative" || s === "optimistic" ? s : "base";
  return { inputs, scenario, presetId: p.get("p"), fromUrl: found };
}
