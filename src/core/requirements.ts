import { goldValue } from "./gold";
import type { State } from "./game";

export type Resource =
  | "gold"
  | "stock"
  | "points"
  | "feed"
  | "gear"
  | "parts"
  | "fluid"
  | "slime"
  | "mash"
  | "slimeSoul";

export type Requirement = {
  resource: Resource;
  amount: number;
  reserve?: number;
};

export function available(s: State, resource: Resource): number | string {
  switch (resource) {
    case "gold":
      return s.money;
    case "points":
    case "parts":
    case "fluid":
      return s.lab[resource];
    case "slimeSoul":
      return s.souls.slime;
    case "slime":
    case "mash":
      return s.held.filter((u) => u.crop === resource).length;
    default:
      return s[resource];
  }
}

export function missingAmount(s: State, needed: Requirement) {
  const total = needed.amount + (needed.reserve ?? 0);
  const owned = available(s, needed.resource);
  if (typeof owned === "string") {
    const deficit = goldValue(total) - goldValue(owned);
    return deficit > 0 ? Number(deficit) : 0;
  }
  return Math.max(0, total - owned);
}
