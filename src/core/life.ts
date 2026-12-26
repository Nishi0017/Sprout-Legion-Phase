import { discountedCost, passivePercent } from "./renown";
import type { ProductionCost } from "./productionCost";
import { newAlly } from "./allies";
import { type Requirement } from "./requirements";
import { funds, recordProduction } from "./statistics";
import { goldValue } from "./gold";
import {
  labRules as rules,
  research,
  recipes,
  type Life,
} from "../content/life";
import { gate } from "../content/rules";
import type { State } from "./game";
type Lab = {
  era: number;
  scientist: boolean;
  points: number;
  progress: number;
  researchRemainder: number;
  productCost?: ProductionCost;
  auto: boolean;
  parts: number;
  fluid: number;
  product: Life | null;
  left: number;
};

export function lab(): Lab {
  return {
    era: 0,
    scientist: false,
    points: 0,
    progress: 0,
    researchRemainder: 0,
    auto: false,
    parts: 0,
    fluid: 0,
    product: null,
    left: 0,
  };
}
export type LabAction = {
  type: "lab";
  task: "hire" | "study" | "auto" | "collect";
};
export function advanceResearch(s: State, fifths: number, bonus = 0) {
  const l = s.lab;
  if (!l.scientist || l.points >= rules.cap) return;
  const scaledBonus =
    s.shop.researchCarry + bonus + fifths * passivePercent(s, "research");
  s.shop.researchCarry = scaledBonus % 100;
  const progress = l.researchRemainder + fifths + Math.floor(scaledBonus / 100);
  l.researchRemainder = progress % 5;
  l.progress += Math.floor(progress / 5);
  if (l.progress >= rules.period) {
    l.progress -= rules.period;
    l.points++;
  }
}

export function advanceLab(
  s: State,
  researchFifths = 5,
  production = 1,
  researchBonus = 0,
) {
  const l = s.lab;
  advanceResearch(s, researchFifths, researchBonus);
  if (l.left) {
    l.left = Math.max(0, l.left - production);
    if (!l.left && l.product) recordProduction(s, l.product);
  }
}
export function recipeInputs(k: Life): Requirement[] {
  const r = recipes[k];
  const inputs: Exclude<Requirement, { resource: "gold" }>[] = [
    { resource: "stock", amount: r.stock },
    { resource: "slimeSoul", amount: r.souls },
    { resource: "parts", amount: r.parts },
    { resource: "fluid", amount: r.fluid },
  ];
  return inputs.filter(({ amount }) => amount > 0);
}

export function dispatchBlock(s: State) {
  if (!s.lab.product || s.lab.left) return "完成前です";
  return "";
}

export function operate(s: State, k: LabAction["task"]) {
  const l = s.lab;
  if (!s.advanced) return "里への昇格が必要です";
  if (k === "hire") {
    const money = goldValue(s.money);
    const cost = discountedCost(s, rules.hire, "hire");
    if (l.scientist || money < goldValue(cost))
      return "雇用済み、または資金不足です";
    funds(s, "hire", cost);
    l.scientist = true;
  } else if (k === "study") {
    const cost = research[l.era];
    if (!cost || l.points < cost) return "研究ポイント不足または研究完了です";
    l.points -= cost;
    l.era++;
  } else if (k === "auto") {
    if (l.era < 2) return "魔導産業で解放します";
    l.auto = !l.auto;
  } else if (k === "collect") {
    const block = dispatchBlock(s);
    if (block || !l.product) return block;
    s.units.push(newAlly(s, l.product, gate.x - 3, gate.y, l.productCost));
    delete l.productCost;
    l.product = null;
  } else return "新規生産は独立施設で行います";
  return "";
}
