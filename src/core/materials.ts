import { economy, villageRules } from "../content/rules";
import { labRules } from "../content/life";
import type { State } from "./game";

export const materials = ["stock", "feed", "gear", "parts", "fluid"] as const;
export type Material = (typeof materials)[number];
export const materialLimits = {
  stock: Infinity,
  feed: villageRules.limit,
  gear: villageRules.limit,
  parts: labRules.cap,
  fluid: labRules.cap,
};
export const materialCount = (s: State, id: Material) =>
  id === "parts" || id === "fluid" ? s.lab[id] : s[id];

export function changeMaterial(s: State, id: Material, delta: number) {
  if (id === "parts" || id === "fluid") s.lab[id] += delta;
  else s[id] += delta;
}

export function receiveMaterial(s: State, id: Material, amount: number) {
  const accepted = Math.min(
    amount,
    Math.max(0, materialLimits[id] - materialCount(s, id)),
  );
  changeMaterial(s, id, accepted);
  return accepted;
}

export const saleLots = {
  stock: { qty: 1, gold: economy.sale },
  feed: { qty: 4, gold: 1 },
  gear: { qty: 4, gold: 1 },
  parts: { qty: 1, gold: 1 },
  fluid: { qty: 1, gold: 1 },
};
