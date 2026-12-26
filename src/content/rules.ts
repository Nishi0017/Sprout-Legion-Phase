import { factories } from "./factories";
import { mineRules } from "./mine";
import { life } from "./life";
export const stepMs = 100;
export const waveDelay = 30;
export const plots = [
  [3, 3],
  [4, 3],
  [3, 4],
  [4, 4],
];
export const farm = { gold: 50, price: 1, grow: 50 };
export const gate = { x: 8, y: 4, hp: 12 };
export const slime = { hp: 10, damage: 3, interval: 10, speed: 0.24, range: 1 };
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
    hp: 29,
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
    hp: 6,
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
export const farmManager = { name: "畑の管理人", cost: 40 };
export const farmJobs = Object.keys(jobs) as (keyof typeof jobs)[];
export const housing = {
  beds: 3,
  firstCost: 30,
  door: 41,
  rate: { numerator: 6n, denominator: 5n },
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

export const methods = {
  ranch: {
    name: "牧場",
    cost: 160,
    research: 80,
    job: "牧畜員",
    wage: 65,
    ticks: 120,
  },
  pond: {
    name: "池",
    cost: 140,
    research: 90,
    job: "養殖員",
    wage: 70,
    ticks: 180,
  },
  pier: {
    name: "釣り場",
    cost: 120,
    research: 100,
    job: "釣り人",
    wage: 75,
    ticks: 90,
  },
} as const;
export type Method = keyof typeof methods;
export function special(k: string): k is Method {
  return Object.hasOwn(methods, k);
}
export const specialists = Object.keys(methods) as Method[];
export const villageRules = {
  wave: 3,
  limit: 60,
  fryCost: 2,
  rare: 12,
  seed: 71321,
};
export const creatures = {
  boar: {
    name: "岩イノシシ",
    hp: 34,
    damage: 7,
    interval: 14,
    range: 1,
    speed: 0.31,
    role: "近接",
  },
  turtle: {
    name: "泡ウミガメ",
    hp: 38,
    damage: 3,
    interval: 16,
    range: 1,
    speed: 0.19,
    role: "タンク",
  },
  fin: {
    name: "飛び魚",
    hp: 9,
    damage: 5,
    interval: 10,
    range: 3,
    speed: 0.32,
    role: "遠距離",
  },
  koi: {
    name: "紅蓮鯉",
    hp: 18,
    damage: 12,
    interval: 12,
    range: 5,
    speed: 0.28,
    role: "遠距離",
  },
};
export const fighters = { ...crops, ...creatures, ...life };
export type Species = keyof typeof fighters;
export const allyLife = {
  seconds: {
    slime: 75,
    mash: 105,
    thorn: 60,
    boar: 95,
    turtle: 120,
    fin: 70,
    koi: 85,
    fairy: 100,
    forge: 115,
    mist: 80,
    queen: 110,
  } satisfies Record<Species, number>,
  researchSeconds: 15,
};
export const buildings = {
  ...factories,
  ...methods,
  bed: { name: "畑", cost: 60 },
  road: { name: "道路", cost: 10 },
  house: { name: "住宅", cost: 160 },
  store: { name: "倉庫", cost: 100 },
  mine: mineRules,
};
export type Building = keyof typeof buildings;
export const priceGrowth = {
  building: 4n,
  land: 12n,
  hire: 4n,
  upgrade: 6n,
  frontier: 12n,
};
export const economy = {
  land: 500,
  maxLots: 3,
  maxLevel: 3,
  storage: 30,
  held: 5,
  buffer: 30,
  sale: 2,
  cartLoad: 5,
  dropTicks: 300,
  cartFieldSpeed: 0.3,
  collectorCost: 40,
  exit: 39,
};
export const upgrades = {
  haul: { name: "台車の積載量 +1", cost: 80 },
  power: { name: "攻撃力 +1", cost: 100 },
  longevity: { name: "寿命 +15秒", cost: 150 },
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
export const affinity = {
  boar: "無",
  turtle: "水",
  fin: "水",
  koi: "火",
  fairy: "草",
  forge: "火",
  mist: "水",
  queen: "草",
  slime: "無",
  mash: "草",
  thorn: "草",
};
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

export const chapterSize = 10;
export const waveLabel = (wave: number) =>
  `${Math.floor((wave - 1) / chapterSize) + 1}-${((wave - 1) % chapterSize) + 1}`;
export const bossWave = (wave: number) => wave % chapterSize === 0;

// Chapter 2 tuning is provisional. Keep chapter 1 encounters and rewards intact.
waves.push(
  ...waves.slice(0, chapterSize).map((wave, i) =>
    bossWave(i + 1)
      ? { count: 1, hp: 620, damage: 23, bounty: 110, bonus: 275 }
      : {
          count: 5,
          hp: 40 + i * 3,
          damage: 10 + Math.floor(i / 2),
          bounty: 16 + i,
          bonus: 60 + i * 5,
        },
  ),
);
elements.push("水", "草", "火", "水", "草", "火", "水", "草", "火", "水");

export const lastStoryWave = waves.length;
export const maxWave = Number.MAX_SAFE_INTEGER;

export type Wave = {
  count: number;
  hp: number;
  damage: number;
  element: string;
  bounty: number | string;
  bonus: number | string;
};

const storyWaves: Wave[] = waves.map((wave, i) => ({
  ...wave,
  element: elements[i],
}));
export const maxWaveEnemies = 64;
export const maxFieldMaterials = economy.buffer + maxWaveEnemies;
let cachedWave: { number: number; definition: Wave } | undefined;

export function legacyEnemyHP(wave: number) {
  if (wave <= lastStoryWave) return storyWaves[wave - 1].hp;
  const base = storyWaves[chapterSize + ((wave - 1) % chapterSize)];
  return (
    base.hp +
    Math.floor(Math.sqrt(wave - lastStoryWave) * (bossWave(wave) ? 48 : 20))
  );
}

export function previousWaveDefinition(wave: number): Wave {
  if (wave <= lastStoryWave) return storyWaves[wave - 1];
  const beyond = wave - lastStoryWave;
  const chapterGrowth = BigInt(Math.floor((beyond - 1) / chapterSize) + 1);
  const factor = 1n + chapterGrowth ** 6n;
  const base = storyWaves[chapterSize + ((wave - 1) % chapterSize)];
  const strength = 1 + (beyond - 1) / chapterSize;
  const boss = bossWave(wave);
  const definition = {
    ...base,
    hp: Math.min(
      maxWave,
      Math.round(
        (boss ? 460 : 44) * (1 + 0.34 * strength + 0.22 * strength ** 2),
      ),
    ),
    damage: Math.min(
      maxWave,
      Math.round(
        (boss ? 23 : 10) * (1 + 0.14 * strength + 0.1 * strength ** 1.4),
      ),
    ),
    bounty: (BigInt(base.bounty) * factor).toString(),
    bonus: (BigInt(base.bonus) * factor).toString(),
  };
  return definition;
}

export function waveDefinition(wave: number): Wave {
  if (wave <= lastStoryWave) return storyWaves[wave - 1];
  if (cachedWave?.number === wave) return cachedWave.definition;
  const beyond = wave - lastStoryWave - 1;
  const chapter = Math.floor(beyond / chapterSize);
  const stage = beyond % chapterSize;
  const base = storyWaves[chapterSize + stage];
  const boss = bossWave(wave);
  const size = Math.min(maxWaveEnemies, 5 + Math.floor(beyond / 2));
  // Exponential growth through the playable combat range. The bounded exponent
  // keeps save validation and previews cheap even at synthetic maxWave fixtures.
  const multiplier =
    4n ** BigInt(Math.min(chapter, 56)) * (1n + (BigInt(chapter) + 1n) ** 6n);
  const definition = {
    ...base,
    count: boss ? 1 + Math.floor((size - 5) / 2) : size,
    hp: Math.min(
      maxWave,
      Math.round(
        (boss ? 525 : 72) * 1.82 ** chapter * (boss ? 1 : 1 + stage * 0.065),
      ),
    ),
    damage: Math.min(
      maxWave,
      Math.round(
        (boss ? 25 : 13) * 1.68 ** chapter * (boss ? 1 : 1 + stage * 0.037),
      ),
    ),
    bounty: (BigInt(base.bounty) * multiplier).toString(),
    bonus: (BigInt(base.bonus) * multiplier).toString(),
  };
  cachedWave = { number: wave, definition };
  return definition;
}

export const fieldCapacity = (wave: number) =>
  economy.buffer + (wave > lastStoryWave ? waveDefinition(wave).count : 0);
