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
  if (wave % 10 === 0) return "warden";
  if (wave <= 3) return "sprig";
  return patrols[(wave - 4) % patrols.length][slot % 5];
}

export const combatValue = (base: number, factor: number) =>
  Math.min(Number.MAX_SAFE_INTEGER, Math.max(1, Math.round(base * factor)));
