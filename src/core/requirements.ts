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

export function available(s: State, resource: Resource): number {
  switch (resource) {
    case "gold":
      return Number(s.money);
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
  return Math.max(
    0,
    needed.amount + (needed.reserve ?? 0) - available(s, needed.resource),
  );
}
