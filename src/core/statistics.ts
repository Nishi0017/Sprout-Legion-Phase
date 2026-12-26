import { goldValue, type GoldInput } from "./gold";
import { stepMs, type Species } from "../content/rules";
import type { EnemyKind } from "../content/enemies";
import type { State } from "./game";

export const incomeKinds = [
  "bounty",
  "bonus",
  "sale",
  "refund",
  "mining",
  "mission",
] as const;
export const expenseKinds = [
  "seed",
  "hire",
  "research",
  "construction",
  "land",
] as const;
type IncomeKind = (typeof incomeKinds)[number];
type ExpenseKind = (typeof expenseKinds)[number];
export type FundKind = IncomeKind | ExpenseKind;

export const recentSeconds = 60;
export type Activity = {
  second: number;
  income: string;
  expense: string;
  produced: number;
  kills: number;
};
export type Statistics = {
  startedAt: number | null;
  income: Record<IncomeKind, string>;
  expense: Record<ExpenseKind, string>;
  discovered: Species[];
  unreadDiscoveries: Species[];
  automationReached: boolean;
  produced: Partial<Record<Species, number>>;
  kills: Partial<Record<Species, number>>;
  tapKills: number;
  enemyKills: Partial<Record<EnemyKind, number>>;
  recent: Activity[];
};

export const secondAt = (clock: number) => Math.floor((clock * stepMs) / 1000);

export function statistics(startedAt: number | null = null): Statistics {
  return {
    startedAt,
    income: {
      bounty: "0",
      bonus: "0",
      sale: "0",
      refund: "0",
      mission: "0",
      mining: "0",
    },
    expense: {
      seed: "0",
      hire: "0",
      research: "0",
      construction: "0",
      land: "0",
    },
    discovered: [],
    unreadDiscoveries: [],
    automationReached: false,
    produced: {},
    kills: {},
    tapKills: 0,
    enemyKills: {},
    recent: [],
  };
}

function period(second: number): Activity {
  return { second, income: "0", expense: "0", produced: 0, kills: 0 };
}

function current(s: State) {
  const second = secondAt(s.clock);
  const entries = s.stats.recent;
  const last = entries.at(-1);
  if (last?.second === second) return last;
  while (entries.length && entries[0].second <= second - recentSeconds)
    entries.shift();
  const entry = period(second);
  entries.push(entry);
  return entry;
}

export function funds(s: State, kind: FundKind, amount: GoldInput) {
  const value = goldValue(amount);
  if (!value) return;
  const entry = current(s);
  const balance = goldValue(s.money);
  if (
    kind === "bounty" ||
    kind === "bonus" ||
    kind === "sale" ||
    kind === "refund" ||
    kind === "mission" ||
    kind === "mining"
  ) {
    s.money = (balance + value).toString();
    s.stats.income[kind] = (goldValue(s.stats.income[kind]) + value).toString();
    entry.income = (goldValue(entry.income) + value).toString();
  } else {
    s.money = (balance - value).toString();
    s.stats.expense[kind] = (
      goldValue(s.stats.expense[kind]) + value
    ).toString();
    entry.expense = (goldValue(entry.expense) + value).toString();
  }
}

export function discover(s: State, species: Species, unread = false) {
  if (s.stats.discovered.includes(species)) return;
  s.stats.discovered.push(species);
  if (unread) s.stats.unreadDiscoveries.push(species);
}

export function recordProduction(s: State, species: Species, amount = 1) {
  discover(s, species, true);
  s.stats.produced[species] = (s.stats.produced[species] ?? 0) + amount;
  current(s).produced += amount;
}

export function recordKill(
  s: State,
  species: Species | undefined,
  enemy: EnemyKind = "sprig",
) {
  if (species) {
    discover(s, species, true);
    s.stats.kills[species] = (s.stats.kills[species] ?? 0) + 1;
  } else s.stats.tapKills++;
  s.stats.enemyKills[enemy] = (s.stats.enemyKills[enemy] ?? 0) + 1;
  current(s).kills++;
}

export function recentActivity(s: State) {
  const second = secondAt(s.clock);
  const result = period(second);
  for (const item of s.stats.recent) {
    if (item.second <= second - recentSeconds) continue;
    result.income = (
      goldValue(result.income) + goldValue(item.income)
    ).toString();
    result.expense = (
      goldValue(result.expense) + goldValue(item.expense)
    ).toString();
    result.produced += item.produced;
    result.kills += item.kills;
  }
  return result;
}
