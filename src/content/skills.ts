import { crops, methods, type Species } from "./rules";
import type { EnemyKind } from "./enemies";

type Goal =
  | { produce: Species; count: number }
  | { defeat: EnemyKind; count: number }
  | { era: number };

type Skill = {
  name: string;
  effect: string;
  cost: number;
  soul?: { species: Species; count: number };
  column: number;
  row: number;
  parents: readonly SkillId[];
  goals: readonly Goal[];
};

export type SkillId =
  | "farm"
  | "mash"
  | "thorn"
  | "village"
  | "ranch"
  | "pond"
  | "pier"
  | "farmTools"
  | "quickSteps"
  | "slimeGuard"
  | "thornVolley"
  | "frontier";

export const skills: Record<SkillId, Skill> = {
  farm: {
    name: "小さな農場",
    effect: "スライム栽培と畑の管理人",
    cost: 0,
    column: 0,
    row: 0,
    parents: [],
    goals: [],
  },
  mash: {
    name: "マッシュの栽培",
    effect: "前衛のマッシュを育てられる",
    cost: crops.mash.research,
    soul: { species: "slime", count: 1 },
    column: 1,
    row: 1,
    parents: ["farm"],
    goals: [{ produce: "slime", count: 3 }],
  },
  thorn: {
    name: "ソーンの栽培",
    effect: "遠距離攻撃のソーンを育てられる",
    cost: crops.thorn.research,
    soul: { species: "slime", count: 1 },
    column: 1,
    row: 0,
    parents: ["farm"],
    goals: [{ defeat: "sprig", count: 6 }],
  },
  village: {
    name: "生き物の里",
    effect: "生命研究所と生産施設の研究を解放",
    cost: 0,
    column: 1,
    row: 3,
    parents: ["farm"],
    goals: [
      { produce: "slime", count: 6 },
      { defeat: "sprig", count: 6 },
    ],
  },
  farmTools: {
    name: "農具の改良",
    effect: "畑の管理人の作業待ち時間を短縮",
    cost: 90,
    soul: { species: "slime", count: 1 },
    column: 1,
    row: 6,
    parents: ["farm"],
    goals: [{ produce: "slime", count: 10 }],
  },
  ranch: {
    name: "牧場",
    effect: "牧場の建設と牧畜員の雇用",
    cost: methods.ranch.research,
    soul: { species: "mash", count: 1 },
    column: 2,
    row: 1,
    parents: ["mash", "village"],
    goals: [{ produce: "mash", count: 2 }],
  },
  thornVolley: {
    name: "鋭いトゲ",
    effect: "ソーンの攻撃 +2",
    cost: 150,
    soul: { species: "thorn", count: 3 },
    column: 2,
    row: 0,
    parents: ["thorn"],
    goals: [{ produce: "thorn", count: 8 }],
  },
  pond: {
    name: "池",
    effect: "池の建設と養殖員の雇用",
    cost: methods.pond.research,
    soul: { species: "slime", count: 1 },
    column: 2,
    row: 2,
    parents: ["village"],
    goals: [{ defeat: "sprig", count: 10 }],
  },
  pier: {
    name: "釣り場",
    effect: "釣り場の建設と釣り人の雇用",
    cost: methods.pier.research,
    soul: { species: "slime", count: 1 },
    column: 2,
    row: 3,
    parents: ["village"],
    goals: [{ produce: "slime", count: 12 }],
  },
  quickSteps: {
    name: "軽い作業靴",
    effect: "畑・施設を担当するNPCの移動を短縮",
    cost: 140,
    soul: { species: "slime", count: 2 },
    column: 2,
    row: 5,
    parents: ["farmTools"],
    goals: [{ defeat: "sprig", count: 15 }],
  },
  slimeGuard: {
    name: "弾力のある体",
    effect: "スライムの最大HP +3",
    cost: 110,
    soul: { species: "slime", count: 3 },
    column: 2,
    row: 6,
    parents: ["farmTools"],
    goals: [{ produce: "slime", count: 16 }],
  },
  frontier: {
    name: "継続軍団研究",
    effect: "資金と研究ポイントを使う反復強化を解放",
    cost: 0,
    column: 2,
    row: 4,
    parents: ["village"],
    goals: [{ era: 3 }, { defeat: "sprig", count: 30 }],
  },
};

export const skillIds = Object.keys(skills) as SkillId[];
