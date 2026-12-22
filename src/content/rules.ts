export const stepMs = 100;
export const plots = [
  [3, 3],
  [4, 3],
  [3, 4],
  [4, 4],
];
export const farm = { gold: 50, price: 1, grow: 50, active: 12, queue: 20 };
export const gate = { x: 8, y: 4, hp: 12 };
export const slime = { hp: 12, damage: 3, interval: 10, speed: 0.24, range: 1 };
export const foe = {
  interval: 20,
  speed: 0.08,
  range: 1,
  spawn: 14,
  spacing: 2,
};
export const waves = [
  { count: 3, hp: 8, damage: 1, bounty: 5, bonus: 10 },
  { count: 4, hp: 10, damage: 2, bounty: 6, bonus: 15 },
  { count: 5, hp: 12, damage: 3, bounty: 7, bonus: 20 },
];

export const crops = {
  slime: {
    ...slime,
    name: "スライム",
    role: "近接",
    grow: farm.grow,
    price: farm.price,
    research: 0,
  },
  mash: {
    name: "マッシュ",
    role: "タンク",
    grow: 120,
    price: 3,
    research: 60,
    hp: 36,
    damage: 2,
    interval: 15,
    speed: 0.21,
    range: 1,
  },
  thorn: {
    name: "ソーン",
    role: "遠距離",
    grow: 160,
    price: 5,
    research: 80,
    hp: 8,
    damage: 6,
    interval: 15,
    speed: 0.24,
    range: 4,
  },
};
export type Crop = keyof typeof crops;
export const jobs = {
  plant: { name: "種まき係", cost: 40, stage: "empty" },
  water: { name: "水やり係", cost: 40, stage: "seed" },
  harvest: { name: "収穫係", cost: 50, stage: "ready" },
} as const;
export const housing = {
  beds: 3,
  door: 41,
  rate: 1.2,
  workTicks: 9,
  roadTicks: 3,
  grassTicks: 6,
};
export const roads = [26, 34, 42, 50, 51, 52, 53, 45, 37, 29];
export const obstacles = [
  33,
  19,
  20,
  43,
  44,
  ...plots.map(([x, y]) => x + 8 * y),
];

export const buildings = {
  bed: { name: "畑", cost: 60 },
  road: { name: "道路", cost: 10 },
  house: { name: "住宅", cost: 160 },
  store: { name: "倉庫", cost: 100 },
};
export type Building = keyof typeof buildings;
export const economy = {
  land: 500,
  landRate: 1.65,
  maxLots: 3,
  maxLevel: 3,
  storage: 30,
  held: 5,
  buffer: 30,
  sale: 2,
  cartLoad: 5,
  exit: 39,
};
export const upgrades = {
  power: { name: "攻撃力 +1", cost: 100 },
  army: { name: "出撃上限 +4", cost: 150 },
};
export const elements = [
  "無",
  "無",
  "無",
  "火",
  "水",
  "草",
  "火",
  "水",
  "草",
  "火",
];
export const affinity = { slime: "無", mash: "草", thorn: "草" };
export function multiplier(a: string, b: string) {
  const beats = ["火草", "草水", "水火"];
  return beats.includes(a + b) ? 1.5 : beats.includes(b + a) ? 0.75 : 1;
}
waves.push(
  ...Array.from({ length: 6 }, (_, i) => ({
    count: 5,
    hp: 15 + 4 * i,
    damage: 4 + i,
    bounty: 8 + i,
    bonus: 25 + i * 5,
  })),
  { count: 1, hp: 420, damage: 18, bounty: 80, bonus: 200 },
);
