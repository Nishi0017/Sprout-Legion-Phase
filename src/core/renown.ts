import {
  passives,
  passiveRules,
  tapRules,
  type Passive,
} from "../content/renown";
import { chapterSize } from "../content/rules";
import { maxAllyHP } from "./frontier";
import type { State } from "./game";
import { escalatingCost, goldAmount, goldValue, type GoldInput } from "./gold";
import { funds } from "./statistics";

export function renown() {
  return {
    levels: {} as Partial<Record<Passive, number>>,
    unclearedBoss: 0,
    tapLevel: 0,
  };
}

export const passivePercent = (s: State, id: Passive) =>
  (s.renown.levels[id] ?? 0) * passiveRules.percent;

export function discountedCost(
  s: State,
  cost: GoldInput,
  id: "construction" | "hire",
) {
  const discounted =
    (goldValue(cost) * BigInt(100 - passivePercent(s, id)) + 99n) / 100n;
  return goldAmount(discounted > 0n ? discounted : 1n);
}

// The highest completed Wave covers all previous bosses. A boss can also be
// slain before the rest of its Wave, so retain that one pending receipt.
export function proofBalance(s: State) {
  const spent = Object.values(s.renown.levels).reduce(
    (sum, level) => sum + level,
    0,
  );
  return (
    Math.floor(s.best / chapterSize) +
    Number(s.renown.unclearedBoss > s.best) -
    spent
  );
}

export function preserveAllyWounds(s: State, change: () => void) {
  const allies = [
    ...s.units,
    ...s.held,
    ...s.sites.flatMap((b) => (b.batch?.parent ? [b.batch.parent] : [])),
  ];
  const wounds = allies.map((u) => Math.max(0, maxAllyHP(s, u.crop) - u.hp));
  change();
  for (const [index, ally] of allies.entries())
    ally.hp = Math.max(1, maxAllyHP(s, ally.crop) - wounds[index]);
}

export function trainPassive(s: State, id: Passive) {
  if (!Object.hasOwn(passives, id)) return "強化の種類を確認してください";
  const level = s.renown.levels[id] ?? 0;
  if (level >= passiveRules.cap) return "最大レベルです";
  if (proofBalance(s) < 1) return "討伐の証が不足しています";
  const apply = () => {
    s.renown.levels[id] = level + 1;
  };
  if (id === "hp") preserveAllyWounds(s, apply);
  else apply();
  return "";
}

export function resetPassives(s: State) {
  if (!Object.keys(s.renown.levels).length) return "振り直せる強化がありません";
  if (goldValue(s.money) < BigInt(passiveRules.resetGold))
    return "振り直し資金が不足しています";
  funds(s, "research", passiveRules.resetGold);
  preserveAllyWounds(s, () => {
    s.renown.levels = {};
  });
  return "";
}

export const tapCost = (s: State) =>
  escalatingCost(tapRules.firstCost, tapRules.costFactor, s.renown.tapLevel);
export function studyTap(s: State) {
  if (s.renown.tapLevel >= tapRules.maxLevel) return "研究上限です";
  const cost = tapCost(s);
  if (goldValue(s.money) < goldValue(cost)) return "研究資金が不足しています";
  funds(s, "research", cost);
  s.renown.tapLevel++;
  return "";
}
export const tapDamage = (s: State) =>
  Math.floor(
    ((tapRules.baseDamage + s.renown.tapLevel * tapRules.damagePerLevel) *
      (100 + passivePercent(s, "tap"))) /
      100,
  );
