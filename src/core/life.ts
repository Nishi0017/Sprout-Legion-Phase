import { maxAllyHP } from "./frontier";
import { missingAmount, type Requirement } from "./requirements";
import { funds, recordProduction } from "./statistics";
import { goldValue } from "./gold";
import {
  labRules as rules,
  research,
  processing,
  recipes,
  type Life,
} from "../content/life";
import { farm, economy, gate } from "../content/rules";
import type { State } from "./game";
import { active, dispatch } from "./estate";
export function lab() {
  return {
    era: 0,
    scientist: false,
    points: 0,
    progress: 0,
    auto: false,
    parts: 0,
    fluid: 0,
    product: null as Life | null,
    left: 0,
  };
}
export type LabAction = {
  type: "lab";
  task: "hire" | "study" | "auto" | "collect" | keyof typeof processing | Life;
};
export function advanceLab(s: State) {
  const l = s.lab;
  if (l.scientist && l.points < rules.cap && ++l.progress >= rules.period) {
    l.progress = 0;
    l.points++;
  }
  if (l.left && --l.left === 0 && l.product) recordProduction(s, l.product);
  if (l.auto && s.stock > rules.keep) {
    funds(s, "sale", (s.stock - rules.keep) * economy.sale);
    s.stock = rules.keep;
  }
}
export function recipeInputs(k: Life): Requirement[] {
  const r = recipes[k];
  const inputs: Requirement[] = [
    { resource: "stock", amount: r.stock },
    { resource: "slimeSoul", amount: r.souls },
    { resource: "slime", amount: r.held, reserve: 1 },
    { resource: "parts", amount: r.parts },
    { resource: "fluid", amount: r.fluid },
  ];
  return inputs.filter(({ amount }) => amount > 0);
}

export function recipeBlock(s: State, k: Life) {
  if (!s.advanced) return "里への昇格が必要です";
  if (s.lab.era < recipes[k].era) return "未解放";
  if (s.lab.product) return "設備使用中";
  const missing = recipeInputs(k).filter((input) => missingAmount(s, input));
  if (missing.some(({ resource }) => resource !== "slime"))
    return "倉庫素材・加工品・スライム魂を確認してください";
  if (missing.length)
    return "取り置きスライムを消費分より1体多く確保してください";
  return "";
}
export function dispatchBlock(s: State) {
  if (!s.lab.product || s.lab.left) return "完成前です";
  return s.units.length >= active(s) && s.queue.length >= farm.queue
    ? "出撃待ち満員"
    : "";
}

export function operate(s: State, k: LabAction["task"]) {
  const l = s.lab;
  if (!s.advanced) return "里への昇格が必要です";
  if (k === "hire") {
    const money = goldValue(s.money);
    if (l.scientist || money < rules.hire)
      return "雇用済み、または資金不足です";
    funds(s, "hire", rules.hire);
    l.scientist = true;
  } else if (k === "study") {
    const cost = research[l.era];
    if (!cost || l.points < cost) return "研究ポイント不足または研究完了です";
    l.points -= cost;
    l.era++;
  } else if (k === "auto") {
    if (l.era < 2) return "魔導産業で解放します";
    l.auto = !l.auto;
  } else if (k === "parts" || k === "fluid") {
    const p = processing[k];
    if (l.era < p.era || s.stock < p.cost || l[k] >= rules.cap)
      return "未研究、素材不足または保管上限です";
    s.stock -= p.cost;
    l[k]++;
  } else if (k === "collect") {
    const block = dispatchBlock(s);
    if (block || !l.product) return block;
    dispatch(s, {
      id: s.nextId++,
      crop: l.product,
      x: gate.x - 3,
      y: gate.y,
      hp: maxAllyHP(s, l.product),
      cool: 0,
      hit: 0,
    });
    l.product = null;
  } else {
    if (!Object.hasOwn(recipes, k)) return "未知のレシピです";
    const r = recipes[k];
    const error = recipeBlock(s, k);
    if (error) return error;
    const held = s.held.filter((u) => u.crop === "slime");
    const used = held.slice(0, r.held);
    s.held = s.held.filter((u) => !used.includes(u));
    s.stock -= r.stock;
    l.parts -= r.parts;
    l.fluid -= r.fluid;
    s.souls.slime -= r.souls;
    l.product = k;
    l.left = r.ticks;
  }
  return "";
}
