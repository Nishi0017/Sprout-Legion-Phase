import { bossWave, lastStoryWave, type Wave } from "./rules";

export const enemies = {
  sprig: {
    name: "芽ゴブリン",
    hp: 1,
    damage: 1,
    speed: 0.08,
    range: 1,
    interval: 20,
  },
  shell: {
    name: "岩甲獣",
    hp: 1.4,
    damage: 0.85,
    speed: 0.052,
    range: 1,
    interval: 25,
  },
  fang: {
    name: "野ツメ",
    hp: 0.72,
    damage: 0.76,
    speed: 0.12,
    range: 1,
    interval: 15,
  },
  wisp: {
    name: "火灯ウィスプ",
    hp: 0.75,
    damage: 0.7,
    speed: 0.068,
    range: 2.4,
    interval: 25,
  },
  spore: {
    name: "胞子まき",
    hp: 0.95,
    damage: 0.8,
    speed: 0.061,
    range: 3.1,
    interval: 32,
  },
  maul: {
    name: "震岩獣",
    hp: 1.7,
    damage: 1.05,
    speed: 0.049,
    range: 1.05,
    interval: 32,
  },
  warden: {
    name: "遺跡の番人",
    hp: 1,
    damage: 1,
    speed: 0.08,
    range: 1,
    interval: 20,
  },
} as const;
export type EnemyKind = keyof typeof enemies;

const patrols: readonly (readonly EnemyKind[])[] = [
  ["sprig", "fang", "sprig", "shell", "wisp"],
  ["shell", "sprig", "wisp", "fang", "sprig"],
  ["fang", "wisp", "sprig", "fang", "shell"],
];

export function enemyKind(wave: number, slot: number): EnemyKind {
  if (bossWave(wave) && slot === 0) return "warden";
  if (wave >= 26 && slot % 6 === 3) return "maul";
  if (wave >= 22 && slot % 5 === 2) return "spore";
  if (wave <= 3) return "sprig";
  return patrols[(wave - 4) % patrols.length][slot % 5];
}

export const combatValue = (base: number, factor: number) =>
  Math.min(Number.MAX_SAFE_INTEGER, Math.max(1, Math.round(base * factor)));

export function enemyHP(def: Wave, wave: number, kind: EnemyKind) {
  const escort = bossWave(wave) && kind !== "warden" && wave > lastStoryWave;
  return combatValue(def.hp, enemies[kind].hp * (escort ? 0.23 : 1));
}

export function enemyDamage(def: Wave, wave: number, kind: EnemyKind) {
  const escort = bossWave(wave) && kind !== "warden" && wave > lastStoryWave;
  return combatValue(def.damage, enemies[kind].damage * (escort ? 0.68 : 1));
}

export function enemyArea(kind: EnemyKind, wave: number) {
  switch (kind) {
    case "spore":
      return { radius: 1.2, falloff: 0.42, windup: 5 };
    case "maul":
      return { radius: 1.55, falloff: 0.5, windup: 7 };
    case "warden":
      if (wave > lastStoryWave) return { radius: 1.9, falloff: 0.58, windup: 10 };
  }
}
