export const potions = {
  harvest: {
    name: "豊穣の秘薬",
    effect: "生産速度",
    percent: 50,
    price: 2,
    durationMs: 600_000,
  },
  courage: {
    name: "勇気の秘薬",
    effect: "味方の攻撃力",
    percent: 30,
    price: 3,
    durationMs: 600_000,
  },
  fortune: {
    name: "富の秘薬",
    effect: "通常討伐報酬",
    percent: 50,
    price: 3,
    durationMs: 600_000,
  },
  wisdom: {
    name: "知恵の秘薬",
    effect: "研究ポイント獲得速度",
    percent: 50,
    price: 2,
    durationMs: 600_000,
  },
} as const;

export type Potion = keyof typeof potions;
export const potionIds = Object.keys(potions) as Potion[];
