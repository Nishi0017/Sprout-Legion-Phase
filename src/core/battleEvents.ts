import type { Gold } from "./gold";

export type BattlePoint = { id?: number; x: number; y: number };

export type Victory = {
  kind: "victory";
  wave: number;
  defeated: number;
  bounty: Gold;
  bonus: Gold;
  first: boolean;
};

export type BattleImpact = {
  kind: "damage" | "heal";
  from: BattlePoint;
  to: BattlePoint;
  amount: number;
  ranged?: boolean;
  radius?: number;
  advantage?: boolean;
  defeated?: boolean;
  gold?: Gold;
};

export type BattleEvent = BattleImpact | Victory;
export type BattleListener = (event: BattleEvent) => void;
