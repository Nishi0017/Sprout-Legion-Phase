import { fighters, type Species } from "../content/rules";
import { goldValue } from "./gold";
import type { State } from "./game";
import { hasSkill } from "./skills";
import { funds } from "./statistics";

export const frontier = {
  pointCost: 5,
  baseCost: 2000n,
  hpPerLevel: 2,
  maxLevel: 1000000,
};

export const frontierCost = (s: State) =>
  frontier.baseCost * (BigInt(s.frontierLevel) + 1n) ** 4n;

export const maxAllyHP = (s: State, kind: Species) =>
  fighters[kind].hp +
  frontier.hpPerLevel * s.frontierLevel +
  (kind === "slime" && hasSkill(s, "slimeGuard") ? 3 : 0);

export function frontierBlock(s: State) {
  if (s.lab.era < 3 || !hasSkill(s, "frontier"))
    return "スキルツリーで継続軍団研究を解放してください";
  if (s.frontierLevel >= frontier.maxLevel) return "研究上限です";
  if (s.lab.points < frontier.pointCost) return "研究ポイントが不足しています";
  if (goldValue(s.money) < frontierCost(s)) return "研究資金が不足しています";
  return "";
}

export function studyFrontier(s: State) {
  const block = frontierBlock(s);
  if (block) return block;
  funds(s, "research", frontierCost(s));
  s.lab.points -= frontier.pointCost;
  s.frontierLevel++;
  // Apply the max-HP increase equally to the current HP so wounds remain.
  for (const ally of [...s.units, ...s.held]) ally.hp += frontier.hpPerLevel;
  for (const site of s.sites)
    if (site.batch?.parent) site.batch.parent.hp += frontier.hpPerLevel;
  return "";
}
