import { goldAmount, goldValue, type Gold } from "./gold";
import type { State } from "./game";

export type Resource =
  | "gold"
  | "stock"
  | "points"
  | "feed"
  | "gear"
  | "parts"
  | "fluid"
  | "slimeSoul";

export type Requirement =
  | { resource: "gold"; amount: Gold }
  | { resource: Exclude<Resource, "gold">; amount: number };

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
    default:
      return s[resource];
  }
}

export function missingAmount(s: State, needed: Requirement) {
  if (needed.resource === "gold") {
    const deficit = goldValue(needed.amount) - goldValue(s.money);
    return deficit > 0 ? goldAmount(deficit) : 0;
  }
  return Math.max(0, needed.amount - Number(available(s, needed.resource)));
}
