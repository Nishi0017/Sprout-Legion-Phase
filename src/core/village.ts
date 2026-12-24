import { newAlly } from "./allies";
import { goldValue } from "./gold";
import {
  methods,
  special,
  villageRules as rules,
  type Method,
  creatures,
  crops,
  gate,
} from "../content/rules";
import { funds, recordProduction } from "./statistics";
import { point, type Structure } from "./estate";
import { missingAmount, type Requirement } from "./requirements";
import { unlockSkill } from "./skills";
import type { State, Unit } from "./game";
export type Batch = {
  parent?: Unit;
  seeking?: boolean;
  nursery?: boolean;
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
  | { type: "tend"; tile: number; automatic?: boolean }
  | { type: "pauseSite"; tile: number }
  | { type: "retire"; tile: number };
export function capacity(b: Structure) {
  return b.kind === "pond" ? b.level + 1 : b.level;
}
export function facilityInputs(b: Structure): Requirement[] {
  const p = b.batch;
  if (!p || p.ready.length || p.remaining) return [];
  if (b.kind === "ranch" && !p.parent) return [];
  if (b.kind === "pier") return [{ resource: "gear", amount: 1 }];
  if (b.kind === "pond" && !p.fry)
    return [{ resource: "gold", amount: rules.fryCost * capacity(b) }];
  return [{ resource: "feed", amount: p.fry || 1 }];
}

export function ranchDemand(s: State) {
  const staffed = s.workers.some((w) => w.job === "ranch");
  return s.sites.find(
    (b) =>
      !!(
        b.kind === "ranch" &&
        b.batch &&
        !b.batch.paused &&
        !b.batch.parent &&
        !b.batch.nursery &&
        (staffed || b.batch.seeking) &&
        !s.units.some((u) => u.ranch === b.tile)
      ),
  );
}

export function parentSeed(s: State) {
  return (
    !!ranchDemand(s) &&
    !s.plots.some((p) => p.stage !== "empty" && p.crop === "mash")
  );
}

export function routeParent(s: State, ally: Unit) {
  if (ally.crop !== "mash" || ally.x >= gate.x || ally.ranch !== undefined)
    return;
  const ranch = ranchDemand(s);
  if (ranch) ally.ranch = ranch.tile;
}

export function nurseryNeeded(s: State, b: Structure) {
  return (
    b.kind === "ranch" &&
    !!b.batch &&
    !b.batch.parent &&
    !b.batch.ready.length &&
    !b.batch.remaining &&
    !s.workers.some((w) => w.job === "farmer") &&
    !s.plots.some((p) => p.stage !== "empty" && p.crop === "mash") &&
    !s.units.some(
      (u) =>
        u.ranch === b.tile ||
        (u.crop === "mash" && u.x < gate.x && u.ranch === undefined),
    )
  );
}

export function shortage(s: State, b: Structure, automatic = false) {
  const p = b.batch!;
  if (p.ready.length) return "";
  if (p.remaining) return "育成・釣り中";
  if (b.kind === "ranch" && !p.parent && automatic) {
    if (!nurseryNeeded(s, b)) return "親用マッシュの到着待ち";
    return goldValue(s.money) < crops.mash.price
      ? "親用マッシュの種代不足"
      : "";
  }
  const missing = facilityInputs(b).find((need) => missingAmount(s, need));
  switch (missing?.resource) {
    case "gear":
      return automatic && s.stock >= rules.craftCost
        ? ""
        : "釣具不足。敵素材から加工できます";
    case "gold":
      return "稚体の購入資金不足";
    case "feed":
      return automatic && s.stock >= rules.craftCost
        ? ""
        : "餌不足。敵素材から加工できます";
    default:
      return "";
  }
}
export function taskLabel(b: Structure) {
  const p = b.batch!;
  if (p.ready.length) return creatures[p.ready[0]].name + "を出撃";
  if (p.remaining) return "残り " + Math.ceil(p.remaining / 10) + " 秒";
  if (b.kind === "ranch" && !p.parent)
    return p.seeking ? "親用マッシュを待機中" : "次のマッシュを親に迎える";
  if (b.kind === "pier") return "釣具1で釣る";
  if (b.kind === "pond" && !p.fry)
    return (
      "稚体" + capacity(b) + "体を購入 " + rules.fryCost * capacity(b) + " G"
    );
  return "餌を" + (p.fry || 1) + "個与える";
}
export function produce(s: State, b: Structure, automatic = false) {
  const p = b.batch!;
  const error = shortage(s, b, automatic);
  if (error) return error;
  if (p.ready.length) {
    const kind = p.ready.shift()!;
    const [x, y] = point(b.tile);
    s.units.push(newAlly(s, kind, x, y));
  } else if (b.kind === "ranch" && !p.parent) {
    const index = s.held.findIndex((u) => u.crop === "mash");
    if (index >= 0) p.parent = s.held.splice(index, 1)[0];
    else if (automatic) {
      funds(s, "seed", crops.mash.price);
      p.nursery = true;
      p.remaining = Math.ceil(crops.mash.grow / b.level);
    } else p.seeking = true;
  } else if (b.kind === "pond" && !p.fry) {
    p.fry = capacity(b);
    funds(s, "seed", rules.fryCost * p.fry);
  } else if (special(b.kind)) {
    const item = b.kind === "pier" ? "gear" : "feed";
    const used = b.kind === "pier" ? 1 : p.fry || 1;
    if (s[item] < used) {
      s.stock -= rules.craftCost;
      s[item] += rules[item];
    }
    s[item] -= used;
    p.remaining = Math.ceil(methods[b.kind].ticks / b.level);
  }
  return "";
}
export function growVillage(s: State) {
  if (!s.advanced) return;
  for (const b of s.sites) {
    const p = b.batch;
    if (!p || !p.remaining || --p.remaining) continue;
    if (p.nursery) {
      delete p.nursery;
      const [x, y] = point(b.tile);
      p.parent = newAlly(s, "mash", x, y);
      recordProduction(s, "mash");
      continue;
    }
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
  if (a.type === "advance") return unlockSkill(s, "village");
  if (!s.advanced) return "生き物の里へ進化してください";
  if (a.type === "study")
    return special(a.method)
      ? unlockSkill(s, a.method)
      : "施設研究を確認してください";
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
    const [x, y] = point(b.tile);
    s.units.push({ ...p.parent, x, y });
    delete p.parent;
    p.paused = true;
    p.seeking = false;
    return "";
  }
  return produce(s, b, !!a.automatic);
}
