export type BattlePoint = { id?: number; x: number; y: number };

export type Victory = {
  kind: "victory";
  wave: number;
  defeated: number;
  bounty: number;
  bonus: number;
  first: boolean;
};

export type BattleImpact = {
  kind: "damage" | "heal";
  from: BattlePoint;
  to: BattlePoint;
  amount: number;
  ranged?: boolean;
  advantage?: boolean;
  defeated?: boolean;
  gold?: number;
};

export type BattleEvent = BattleImpact | Victory;
export type BattleListener = (event: BattleEvent) => void;
