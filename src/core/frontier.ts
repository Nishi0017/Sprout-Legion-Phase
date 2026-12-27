import { supportRules } from "../content/renown";
import { passivePercent } from "./renown";
import {
  affinity,
  fighters,
  maxWave,
  priceGrowth,
  type Species,
} from "../content/rules";
import { goldValue } from "./gold";
import type { State } from "./game";
import { hasSkill } from "./skills";
import { funds } from "./statistics";

export const frontier = {
  pointCost: 5,
  baseCost: 4000n,
  hpPerLevel: 2,
  maxLevel: 1000000,
};

let lastPrice: { level: number; cost: bigint } | undefined;
export function frontierCost(s: State) {
  const level = s.frontierLevel;
  if (lastPrice?.level === level) return lastPrice.cost;
  const cost = frontier.baseCost * priceGrowth.frontier ** BigInt(level);
  lastPrice = { level, cost };
  return cost;
}

export const frontierFactor = (level: number) => 2 ** Math.min(level, 53);

export const previousAllyHP = (
  s: State,
  kind: Species,
  level = s.frontierLevel,
) =>
  fighters[kind].hp +
  frontier.hpPerLevel * level +
  (kind === "slime" && hasSkill(s, "slimeGuard") ? 3 : 0);

export const maxAllyHP = (s: State, kind: Species, level = s.frontierLevel) =>
  Math.min(
    maxWave,
    Math.floor(
      (previousAllyHP(s, kind, level) *
        frontierFactor(level) *
        (100 + passivePercent(s, "hp"))) /
        100,
    ),
  );

export function allyAttack(
  s: State,
  kind: Species,
  { level = s.frontierLevel, element = 1, forged = false, potion = 0 } = {},
) {
  const flat =
    fighters[kind].damage +
    (kind === "thorn" && hasSkill(s, "thornVolley") ? 2 : 0) +
    s.power +
    level +
    (forged ? supportRules.forgeFlat : 0);
  const percent = potion + passivePercent(s, "attack");
  const factor =
    (100 + percent + (forged ? supportRules.forgeAttack : 0)) / 100;
  return Math.min(
    maxWave,
    Math.max(1, Math.floor(flat * frontierFactor(level) * element * factor)),
  );
}

export const flowerHealing = (era: number, level: number) =>
  (supportRules.flowerBase + era * supportRules.flowerPerEra) *
  frontierFactor(level);

const species = Object.keys(fighters) as Species[];

function improvesCombat(s: State) {
  const level = s.frontierLevel + 1;
  const oldHeal = flowerHealing(s.lab.era, s.frontierLevel);
  const newHeal = flowerHealing(s.lab.era, level);
  return species.some((kind) => {
    const hp = maxAllyHP(s, kind);
    const element = affinity[kind] === "無" ? 1 : 0.75;
    return (
      maxAllyHP(s, kind, level) > hp ||
      allyAttack(s, kind, { level, element }) >
        allyAttack(s, kind, { element }) ||
      Math.min(hp - 1, newHeal) > Math.min(hp - 1, oldHeal)
    );
  });
}

export function frontierLimit(s: State) {
  if (s.frontierLevel >= frontier.maxLevel) return "研究上限です";
  return improvesCombat(s)
    ? ""
    : "能力上限に達し、次の研究で戦力が上がりません";
}

export function frontierBlock(s: State) {
  if (s.lab.era < 3 || !hasSkill(s, "frontier"))
    return "スキルツリーで継続軍団研究を解放してください";
  const limit = frontierLimit(s);
  if (limit) return limit;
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
  const parents = s.sites.flatMap((site) =>
    site.batch?.parent ? [site.batch.parent] : [],
  );
  for (const ally of [...s.units, ...s.held, ...parents]) {
    const previous = maxAllyHP(s, ally.crop, s.frontierLevel - 1);
    ally.hp = maxAllyHP(s, ally.crop) - Math.max(0, previous - ally.hp);
  }
  return "";
}
