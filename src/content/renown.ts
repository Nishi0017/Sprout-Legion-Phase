export const passives = {
  production: "生産速度",
  attack: "味方の攻撃力",
  hp: "味方の最大HP",
  construction: "建設・施設強化費",
  hire: "雇用費",
  bounty: "通常討伐報酬",
  research: "研究ポイント獲得速度",
  tap: "タップ攻撃力",
} as const;
export type Passive = keyof typeof passives;
export const passiveIds = Object.keys(passives) as Passive[];
export const passiveRules = { cap: 50, percent: 1, resetGold: 100 } as const;
export const tapRules = {
  cooldownMs: 300,
  baseDamage: 2,
  damagePerLevel: 3,
  maxLevel: 20,
  firstCost: 25n,
  costFactor: 2n,
} as const;

export const supportRules = {
  flowerBase: 6,
  flowerPerEra: 2,
  starHeal: 12,
  forgeAttack: 12,
  forgeFlat: 2,
  mistWeakness: 18,
  turtleGuard: 25,
  radius: 3.4,
  laneWidth: 0.46,
  lanes: 7,
} as const;
