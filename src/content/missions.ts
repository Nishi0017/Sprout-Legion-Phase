import type { Potion } from "./potions";
import type { State } from "../core/game";

export const missionGroups = {
  main: "メイン",
  sub: "サブ",
  achievement: "実績",
} as const;
export type MissionGroup = keyof typeof missionGroups;
export type MissionReward = {
  gold?: number;
  stock?: number;
  slimeSoul?: number;
  points?: number;
};
export type Mission = {
  id: string;
  group: MissionGroup;
  title: string;
  hint: string;
  goal: number;
  count: (s: State) => number;
  available?: (s: State) => boolean;
  reward: MissionReward;
  special: { medals: number; potion?: Potion };
};

// IDs are permanent save keys. Keep released missions in the same main-story order.
export const missions: readonly Mission[] = [
  {
    id: "first-slime",
    group: "main",
    title: "最初の仲間",
    goal: 1,
    hint: "畑に芽スライムの種をまき、水をやって、育ったら収穫しよう。",
    count: (s) =>
      Math.max(
        s.stats.produced.slime ?? 0,
        Number(s.stats.discovered.includes("slime")),
      ),
    reward: { gold: 4 },
    special: { medals: 2, potion: "harvest" },
  },
  {
    id: "first-win",
    group: "main",
    title: "最初の勝利",
    goal: 1,
    hint: "仲間を育て、Wave 1-1に出撃して勝利しよう。",
    count: (s) => s.best,
    reward: { gold: 8, slimeSoul: 1 },
    special: { medals: 2, potion: "courage" },
  },
  {
    id: "farm-staff",
    group: "main",
    title: "農場の自動化",
    goal: 1,
    hint: "住宅を建て、雇用画面から畑の管理人を迎えよう。",
    count: (s) => Number(s.stats.automationReached),
    reward: { gold: 12 },
    special: { medals: 2 },
  },
  {
    id: "village",
    group: "main",
    title: "生き物の里",
    goal: 1,
    hint: "経営のスキルツリーで「生き物の里」の解放条件を確認しよう。",
    count: (s) => Number(s.advanced),
    reward: { stock: 2 },
    special: { medals: 3 },
  },
  {
    id: "scientist",
    group: "main",
    title: "研究のはじまり",
    goal: 1,
    hint: "経営の「里」から生命研究所を開き、研究員を雇おう。",
    count: (s) => Number(s.lab.scientist || s.lab.era > 0),
    reward: { points: 1 },
    special: { medals: 2, potion: "wisdom" },
  },
  {
    id: "era-one",
    group: "main",
    title: "次の時代へ",
    goal: 1,
    hint: "研究ポイントを貯め、生命研究所で次の時代へ進もう。",
    count: (s) => s.lab.era,
    reward: { gold: 20, stock: 2 },
    special: { medals: 3 },
  },
  {
    id: "village-method",
    group: "sub",
    title: "育て方を広げる",
    goal: 1,
    hint: "スキルツリーで釣り場・池・牧場のいずれかを解放しよう。",
    available: (s) => s.advanced,
    count: (s) => s.studies.length,
    reward: { gold: 12 },
    special: { medals: 2 },
  },
  {
    id: "pond-production",
    group: "sub",
    title: "池の仲間",
    goal: 3,
    hint: "池で泡ウミガメを累計3体育てよう。",
    available: (s) => s.advanced && s.studies.includes("pond"),
    count: (s) => s.stats.produced.turtle ?? 0,
    reward: { stock: 2 },
    special: { medals: 3 },
  },
  {
    id: "new-era",
    group: "sub",
    title: "時代の研究",
    goal: 2,
    hint: "生命研究所でさらに次の時代へ進もう。",
    available: (s) => s.lab.era >= 1,
    count: (s) => s.lab.era,
    reward: { points: 3 },
    special: { medals: 3 },
  },
];

type Achievement = Pick<Mission, "title" | "hint" | "count"> & {
  levels: readonly Pick<Mission, "id" | "goal" | "reward" | "special">[];
};

export const achievements = {
  slime: {
    title: "芽スライムの群れ",
    hint: "芽スライムの累計生産数",
    count: (s) => s.stats.produced.slime ?? 0,
    levels: [
      {
        id: "slime-ten",
        goal: 10,
        reward: { gold: 10, slimeSoul: 2 },
        special: { medals: 2 },
      },
      { id: "slime-2", goal: 25, reward: { gold: 15 }, special: { medals: 2 } },
      { id: "slime-3", goal: 50, reward: { gold: 20 }, special: { medals: 2 } },
      {
        id: "slime-4",
        goal: 100,
        reward: { gold: 30 },
        special: { medals: 3 },
      },
      {
        id: "slime-5",
        goal: 200,
        reward: { gold: 45 },
        special: { medals: 3 },
      },
      {
        id: "slime-6",
        goal: 400,
        reward: { gold: 65 },
        special: { medals: 4 },
      },
      {
        id: "slime-7",
        goal: 750,
        reward: { gold: 90 },
        special: { medals: 4 },
      },
      {
        id: "slime-8",
        goal: 1250,
        reward: { gold: 120 },
        special: { medals: 5 },
      },
      {
        id: "slime-9",
        goal: 2000,
        reward: { gold: 160 },
        special: { medals: 5 },
      },
      {
        id: "slime-10",
        goal: 3500,
        reward: { gold: 210 },
        special: { medals: 6 },
      },
    ],
  },
  enemy: {
    title: "門を守る軍団",
    hint: "敵の累計討伐数",
    count: (s) =>
      s.stats.tapKills +
      Object.values(s.stats.kills).reduce((sum, n) => sum + n, 0),
    levels: [
      {
        id: "enemy-thirty",
        goal: 30,
        reward: { stock: 3 },
        special: { medals: 3, potion: "fortune" },
      },
      { id: "enemy-2", goal: 75, reward: { stock: 5 }, special: { medals: 2 } },
      {
        id: "enemy-3",
        goal: 150,
        reward: { stock: 8 },
        special: { medals: 3 },
      },
      {
        id: "enemy-4",
        goal: 300,
        reward: { stock: 12 },
        special: { medals: 3 },
      },
      {
        id: "enemy-5",
        goal: 600,
        reward: { stock: 18 },
        special: { medals: 4 },
      },
      {
        id: "enemy-6",
        goal: 1200,
        reward: { stock: 25 },
        special: { medals: 4 },
      },
      {
        id: "enemy-7",
        goal: 2400,
        reward: { stock: 35 },
        special: { medals: 5 },
      },
      {
        id: "enemy-8",
        goal: 4500,
        reward: { stock: 50 },
        special: { medals: 5 },
      },
      {
        id: "enemy-9",
        goal: 8000,
        reward: { stock: 70 },
        special: { medals: 6 },
      },
      {
        id: "enemy-10",
        goal: 14000,
        reward: { stock: 100 },
        special: { medals: 7 },
      },
    ],
  },
} satisfies Record<string, Achievement>;

export const achievementMissions = Object.entries(achievements).flatMap(
  ([series, { title, hint, count, levels }]) =>
    (levels as Achievement["levels"]).map((level, index) => ({
      ...level,
      title: `${title} Lv${index + 1}`,
      hint,
      count,
      series,
      group: "achievement" as const,
    })),
);
