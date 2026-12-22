import Decimal from "break_eternity.js";
import {
  labRules as rules,
  research,
  processing,
  recipes,
  life,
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
  if (l.left) l.left--;
  if (l.auto && s.stock > rules.keep) {
    s.money = new Decimal(s.money)
      .add((s.stock - rules.keep) * economy.sale)
      .toString();
    s.stock = rules.keep;
  }
}
export function operate(s: State, k: LabAction["task"]) {
  const l = s.lab;
  if (!s.advanced) return "里への昇格が必要です";
  if (k === "hire") {
    const money = new Decimal(s.money);
    if (l.scientist || money.lt(rules.hire))
      return "雇用済み、または資金不足です";
    s.money = money.sub(rules.hire).toString();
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
    if (!l.product || l.left) return "完成前です";
    if (s.units.length >= active(s) && s.queue.length >= farm.queue)
      return "出撃待ち満員";
    dispatch(s, {
      id: s.nextId++,
      crop: l.product,
      x: gate.x - 3,
      y: gate.y,
      hp: life[l.product].hp,
      cool: 0,
      hit: 0,
    });
    l.product = null;
  } else {
    if (!Object.hasOwn(recipes, k)) return "未知のレシピです";
    const r = recipes[k];
    if (l.product || l.era < r.era) return "設備使用中または未研究です";
    if (
      s.stock < r.stock ||
      l.parts < r.parts ||
      l.fluid < r.fluid ||
      s.souls.slime < r.souls
    )
      return "倉庫素材・加工品・スライム魂を確認してください";
    const held = s.held.filter((u) => u.crop === "slime");
    if (r.held && held.length <= r.held)
      return "取り置きスライムを消費分より1体多く確保してください";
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
