import { mineRules } from "../content/mine";
import type { State } from "./game";
import { goldValue } from "./gold";
import { funds } from "./statistics";

export type Mine = {
  earned: string;
  cycle: { left: number; duration: number; gold: number };
};

function mineCycle(level: number): Mine["cycle"] {
  const { ticks, gold } = mineRules.levels[level - 1];
  return { left: ticks, duration: ticks, gold };
}

export function createMine(level: number): Mine {
  return { earned: "0", cycle: mineCycle(level) };
}

export function advanceMines(s: State, production: number) {
  for (const site of s.sites) {
    const mine = site.mine;
    if (!mine) continue;
    mine.cycle.left -= production;
    if (mine.cycle.left > 0) continue;
    const extra = -mine.cycle.left;
    const next = mineCycle(site.level);
    const income =
      BigInt(mine.cycle.gold) +
      BigInt(Math.floor(extra / next.duration)) * BigInt(next.gold);
    next.left -= extra % next.duration;
    mine.cycle = next;
    funds(s, "mining", income);
    mine.earned = (goldValue(mine.earned) + income).toString();
  }
}
