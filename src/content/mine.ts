export const mineRules = {
  name: "採掘所",
  cost: 32,
  legacyWage: 38,
  levels: [
    { ticks: 200, gold: 2 },
    { ticks: 160, gold: 3 },
    { ticks: 120, gold: 4 },
  ],
} as const;
