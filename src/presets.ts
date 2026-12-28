import type { Inputs } from "./model";

/**
 * Presets are deliberately generic and illustrative: realistic orders of
 * magnitude for a mid-to-large enterprise, not any real company's numbers.
 */
export interface Preset {
  id: string;
  name: string;
  description: string;
  inputs: Inputs;
}

const trust = (score: number) => ({
  trustFreshness: score,
  trustQuality: score,
  trustLineage: score,
  trustOwnership: score,
});

export const PRESETS: Preset[] = [
  {
    id: "banker",
    name: "Banker insights product",
    description: "Client and pipeline insights for 5,000 relationship bankers. Value comes from time saved on prep.",
    inputs: {
      users: 5000,
      decisionsPerUserMonth: 20,
      adoptionY1: 40,
      adoptionY2: 75,
      adoptionY3: 100,
      hoursSavedPerUserMonth: 2.5,
      loadedHourlyCost: 95,
      annualRevenue: 2_000_000,
      revenueAttributionPct: 30,
      annualRiskAvoided: 0,
      annualCostAvoided: 400_000,
      trustFreshness: 80,
      trustQuality: 75,
      trustLineage: 65,
      trustOwnership: 80,
      buildCost: 3_500_000,
      annualRunCost: 1_800_000,
      timeToValueMonths: 6,
    },
  },
  {
    id: "fraud",
    name: "Fraud signals product",
    description: "Real-time risk signals for a 250-person fraud operations team. Value comes from losses avoided.",
    inputs: {
      users: 250,
      decisionsPerUserMonth: 400,
      adoptionY1: 60,
      adoptionY2: 90,
      adoptionY3: 100,
      hoursSavedPerUserMonth: 4,
      loadedHourlyCost: 70,
      annualRevenue: 0,
      revenueAttributionPct: 50,
      annualRiskAvoided: 5_000_000,
      annualCostAvoided: 250_000,
      trustFreshness: 85,
      trustQuality: 80,
      trustLineage: 75,
      trustOwnership: 80,
      buildCost: 2_000_000,
      annualRunCost: 900_000,
      timeToValueMonths: 5,
    },
  },
  {
    id: "regulatory",
    name: "Regulatory reporting product",
    description: "Automated, lineage-backed regulatory reports. Value comes from retiring manual work and a vendor, and needs high trust.",
    inputs: {
      users: 120,
      decisionsPerUserMonth: 15,
      adoptionY1: 50,
      adoptionY2: 90,
      adoptionY3: 100,
      hoursSavedPerUserMonth: 10,
      loadedHourlyCost: 85,
      annualRevenue: 0,
      revenueAttributionPct: 50,
      annualRiskAvoided: 400_000,
      annualCostAvoided: 2_200_000,
      ...trust(90),
      buildCost: 2_400_000,
      annualRunCost: 650_000,
      timeToValueMonths: 9,
    },
  },
  {
    id: "c360",
    name: "Customer 360",
    description: "A unified customer view for marketing and sales. Revenue-led, but the data starts out fragmented and low-trust.",
    inputs: {
      users: 1500,
      decisionsPerUserMonth: 30,
      adoptionY1: 30,
      adoptionY2: 65,
      adoptionY3: 90,
      hoursSavedPerUserMonth: 1,
      loadedHourlyCost: 75,
      annualRevenue: 18_000_000,
      revenueAttributionPct: 40,
      annualRiskAvoided: 0,
      annualCostAvoided: 300_000,
      trustFreshness: 50,
      trustQuality: 40,
      trustLineage: 35,
      trustOwnership: 45,
      buildCost: 2_500_000,
      annualRunCost: 1_000_000,
      timeToValueMonths: 8,
    },
  },
];

/** Defaults on first load: the banker preset, a familiar productivity case. */
export const DEFAULT_PRESET = PRESETS[0];
