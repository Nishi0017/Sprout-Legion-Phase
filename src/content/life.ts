export const labRules = {
  hire: 120,
  period: 30,
  cap: 100,
  keep: 10,
  heal: 6,
  boost: 2,
  weak: 2,
};
export const eras = ["生き物の里", "魔法農業", "魔導産業", "未来生命工学"];
export const research = [3, 9, 15];
export const life = {
  fairy: {
    name: "花の精霊",
    role: "回復",
    hp: 14,
    damage: 3,
    interval: 13,
    range: 4,
    speed: 0.26,
  },
  forge: {
    name: "炉心ゴーレム",
    role: "支援",
    hp: 42,
    damage: 6,
    interval: 16,
    range: 1,
    speed: 0.22,
  },
  mist: {
    name: "霧クラゲ",
    role: "弱体",
    hp: 17,
    damage: 6,
    interval: 11,
    range: 4,
    speed: 0.27,
  },
  queen: {
    name: "星の大精霊",
    role: "回復",
    hp: 27,
    damage: 9,
    interval: 10,
    range: 5,
    speed: 0.29,
  },
};
export type Life = keyof typeof life;
export const recipes: Record<
  Life,
  {
    era: number;
    site: string;
    stock: number;
    souls: number;
    held: number;
    parts: number;
    fluid: number;
    ticks: number;
  }
> = {
  fairy: {
    era: 1,
    site: "祭壇",
    stock: 2,
    souls: 2,
    held: 1,
    parts: 0,
    fluid: 0,
    ticks: 50,
  },
  forge: {
    era: 2,
    site: "工房",
    stock: 2,
    souls: 0,
    held: 0,
    parts: 2,
    fluid: 0,
    ticks: 80,
  },
  mist: {
    era: 3,
    site: "培養槽",
    stock: 1,
    souls: 1,
    held: 1,
    parts: 0,
    fluid: 1,
    ticks: 60,
  },
  queen: {
    era: 3,
    site: "祭壇",
    stock: 4,
    souls: 4,
    held: 2,
    parts: 1,
    fluid: 1,
    ticks: 100,
  },
};
export const products = Object.keys(recipes) as Life[];
export const processing = {
  parts: { name: "部品", cost: 2, era: 2 },
  fluid: { name: "培養液", cost: 3, era: 3 },
};
