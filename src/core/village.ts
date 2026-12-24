import { maxAllyHP } from "./frontier";
import { goldValue } from "./gold";
import {
  methods,
  special,
  villageRules as rules,
  type Method,
  creatures,
  farm,
} from "../content/rules";
import { funds, recordProduction } from "./statistics";
import { holdLimit, active, dispatch, point, type Structure } from "./estate";
import { missingAmount, type Requirement } from "./requirements";
import type { State, Unit } from "./game";
export type Batch = {
  parent?: Unit;
  remaining: number;
  ready: (keyof typeof creatures)[];
  fry: number;
  paused: boolean;
};
export function batch(): Batch {
  return { remaining: 0, ready: [], fry: 0, paused: false };
}
export function village() {
  return {
    advanced: false,
    studies: [] as Method[],
    feed: 0,
    gear: 0,
    seed: rules.seed,
  };
}
export type VillageAction =
  | { type: "advance" }
  | { type: "study"; method: Method }
  | { type: "craft"; item: "feed" | "gear" }
  | { type: "tend"; tile: number }
  | { type: "pauseSite"; tile: number }
  | { type: "retire"; tile: number };
export function locked(s: State) {
  return s.best < rules.wave || !s.unlocked.includes("mash");
}
export function capacity(b: Structure) {
  return b.kind === "pond" ? b.level + 1 : b.level;
}
export function facilityInputs(b: Structure): Requirement[] {
  const p = b.batch;
  if (!p || p.ready.length || p.remaining) return [];
  if (b.kind === "ranch" && !p.parent) return [{ resource: "mash", amount: 1 }];
  if (b.kind === "pier") return [{ resource: "gear", amount: 1 }];
  if (b.kind === "pond" && !p.fry)
    return [{ resource: "gold", amount: rules.fryCost * capacity(b) }];
  return [{ resource: "feed", amount: p.fry || 1 }];
}

export function shortage(s: State, b: Structure) {
  const p = b.batch!;
  if (p.ready.length)
    return s.units.length >= active(s) && s.queue.length >= farm.queue
      ? "出撃待ち満員"
      : "";
  if (p.remaining) return "育成・釣り中";
  const missing = facilityInputs(b).find((need) => missingAmount(s, need));
  switch (missing?.resource) {
    case "mash":
      return "親用マッシュを取り置いてください";
    case "gear":
      return "釣具不足";
    case "gold":
      return "稚体の購入資金不足";
    case "feed":
      return "餌不足";
    default:
      return "";
  }
}
export function taskLabel(b: Structure) {
  const p = b.batch!;
  if (p.ready.length) return creatures[p.ready[0]].name + "を出撃";
  if (p.remaining) return "残り " + Math.ceil(p.remaining / 10) + " 秒";
  if (b.kind === "ranch" && !p.parent) return "マッシュを親にする";
  if (b.kind === "pier") return "釣具1で釣る";
  if (b.kind === "pond" && !p.fry)
    return (
      "稚体" + capacity(b) + "体を購入 " + rules.fryCost * capacity(b) + " G"
    );
  return "餌を" + (p.fry || 1) + "個与える";
}
export function produce(s: State, b: Structure) {
  const p = b.batch!;
  const error = shortage(s, b);
  if (error) return error;
  if (p.ready.length) {
    const kind = p.ready.shift()!;
    const [x, y] = point(b.tile);
    dispatch(s, {
      id: s.nextId++,
      crop: kind,
      x,
      y,
      hp: maxAllyHP(s, kind),
      cool: 0,
      hit: 0,
    });
  } else if (b.kind === "ranch" && !p.parent) {
    const index = s.held.findIndex((u) => u.crop === "mash");
    p.parent = s.held.splice(index, 1)[0];
  } else if (b.kind === "pond" && !p.fry) {
    p.fry = capacity(b);
    funds(s, "seed", rules.fryCost * p.fry);
  } else if (special(b.kind)) {
    if (b.kind === "pier") s.gear--;
    else s.feed -= p.fry || 1;
    p.remaining = Math.ceil(methods[b.kind].ticks / b.level);
  }
  return "";
}
export function growVillage(s: State) {
  if (!s.advanced) return;
  for (const b of s.sites) {
    const p = b.batch;
    if (!p || !p.remaining || --p.remaining) continue;
    if (b.kind === "ranch") p.ready = Array(b.level).fill("boar");
    if (b.kind === "pond") {
      p.ready = Array(p.fry).fill("turtle");
      p.fry = 0;
    }
    if (b.kind === "pier") {
      s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0;
      p.ready.push(s.seed / 4294967296 < rules.rare / 100 ? "koi" : "fin");
    }
    for (const species of p.ready) recordProduction(s, species);
  }
}
export function villageCommand(s: State, a: VillageAction) {
  if (a.type === "advance") {
    if (s.advanced || locked(s)) return "Wave 1-3攻略とマッシュ研究が必要です";
    s.advanced = true;
    return "";
  }
  if (!s.advanced) return "生き物の里へ進化してください";
  if (a.type === "study") {
    if (!special(a.method) || s.studies.includes(a.method))
      return "研究対象を確認してください";
    const cost = methods[a.method].research;
    if (goldValue(s.money) < cost) return "研究資金不足";
    funds(s, "research", cost);
    s.studies.push(a.method);
    return "";
  }
  if (a.type === "craft") {
    if (s.stock < rules.craftCost) return "倉庫に敵素材が必要です";
    if (a.item !== "feed" && a.item !== "gear") return "不正なレシピ";
    if (s[a.item] + rules[a.item] > rules.limit) return "保管上限です";
    s.stock -= rules.craftCost;
    s[a.item] += rules[a.item];
    return "";
  }
  const b = s.sites.find((b) => b.tile === a.tile);
  if (!b?.batch) return "対象施設がありません";
  if (a.type === "pauseSite") {
    b.batch.paused = !b.batch.paused;
    return "";
  }
  if (a.type === "retire") {
    const p = b.batch;
    if (!p.parent || p.remaining || p.ready.length)
      return "育成と出撃を終えてください";
    if (s.held.length >= holdLimit(s)) return "取り置き満杯";
    const home = s.plots.find((q) => q.tile === p.parent?.home) ?? s.plots[0];
    const [x, y] = point(home.tile);
    s.held.push({ ...p.parent, home: home.tile, x, y });
    home.targets.mash = Math.max(
      home.targets.mash,
      s.held.filter((u) => u.home === home.tile && u.crop === "mash").length,
    );
    delete p.parent;
    p.paused = true;
    return "";
  }
  return produce(s, b);
}
