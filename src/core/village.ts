import {
  allowedInputs,
  fulfil,
  priorities,
  siteDemand,
  siteKey,
  type Priority,
} from "./allocation";
import { holdLimit } from "./estate";
import { shareCost, type ProductionCost } from "./productionCost";
import { newAlly } from "./allies";
import { preservesProductionFunds } from "./recovery";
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
  inputCost?: ProductionCost;
  readyCost?: ProductionCost;
  batchSize?: number;
  seeking?: boolean;
  nursery?: boolean;
  remaining: number;
  ready: (keyof typeof creatures)[];
  fry: number;
  paused: boolean;
  priority?: Priority;
  requestUntil?: number;
  sendAll?: boolean;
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
  | { type: "tend"; tile: number; automatic?: boolean }
  | { type: "pauseSite"; tile: number }
  | { type: "productionPriority"; tile: number; priority: Priority }
  | { type: "parentMode"; tile: number; sendAll: boolean }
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
  let candidates: Structure[] | undefined;
  let staffed: boolean | undefined;
  for (const site of s.sites) {
    if (!needsParent(site)) continue;
    staffed ??= s.workers.some((w) => w.job === "ranch");
    if (staffed || site.batch?.seeking) (candidates ??= []).push(site);
  }
  if (!candidates) return;
  const inbound = new Set(
    s.units.flatMap((u) => (u.ranch === undefined ? [] : [u.ranch])),
  );
  if (inbound.size + s.held.length >= holdLimit(s)) return;
  return candidates.find((b) => !inbound.has(b.tile));
}

export function needsParent(b: Structure) {
  const p = b.batch;
  return (
    b.kind === "ranch" &&
    !!p &&
    !p.paused &&
    !p.sendAll &&
    !p.parent &&
    !p.remaining &&
    !p.ready.length &&
    !p.nursery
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
    !b.batch.sendAll &&
    !b.batch.paused &&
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

export function shortage(
  s: State,
  b: Structure,
  automatic = false,
  offline = false,
) {
  if (
    offline &&
    automatic &&
    preservesProductionFunds(s, facilityPurchaseCost(s, b))
  )
    return "離席中の資金温存";
  const p = b.batch!;
  if (p.ready.length) return "";
  if (p.remaining) return "育成・釣り中";
  if (b.kind === "ranch" && !p.parent && automatic) {
    if (!nurseryNeeded(s, b)) return "親用マッシュの到着待ち";
    return goldValue(s.money) < crops.mash.price
      ? "親用マッシュの種代不足"
      : "";
  }
  const allocation = siteDemand(b);
  if (Object.keys(allocation).length) {
    if (allowedInputs(s, allocation, siteKey(b))) return "";
    if (!automatic)
      return b.kind === "pier" ? "釣り具が足りません" : "餌が足りません";
    return b.kind === "pier"
      ? "釣具不足・素材を確保中"
      : "餌不足・素材を確保中";
  }
  return facilityInputs(b).some((need) => missingAmount(s, need))
    ? "稚体の購入資金不足"
    : "";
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
export function facilityPurchaseCost(s: State, b: Structure) {
  const batch = b.batch!;
  if (batch.ready.length || batch.remaining) return 0;
  if (b.kind === "pond" && !batch.fry) return rules.fryCost * capacity(b);
  if (
    b.kind === "ranch" &&
    nurseryNeeded(s, b) &&
    !s.held.some((u) => u.crop === "mash")
  )
    return crops.mash.price;
  return 0;
}

export function produce(
  s: State,
  b: Structure,
  automatic = false,
  offline = false,
) {
  const p = b.batch!;
  const error = shortage(s, b, automatic, offline);
  if (error) return error;
  if (p.ready.length) {
    const kind = p.ready.shift()!;
    const [x, y] = point(b.tile);
    const ally = newAlly(s, kind, x, y);
    if (p.readyCost && p.batchSize)
      ally.cost = shareCost(p.readyCost, p.batchSize);
    if (!p.ready.length) {
      delete p.readyCost;
      delete p.batchSize;
    }
    s.units.push(ally);
  } else if (b.kind === "ranch" && !p.parent) {
    if (p.sendAll) return "すべて出撃の設定です";
    const index = s.held.findIndex((u) => u.crop === "mash");
    if (index >= 0) p.parent = s.held.splice(index, 1)[0];
    else if (automatic) {
      funds(s, "seed", crops.mash.price);
      p.inputCost = { gold: crops.mash.price };
      p.nursery = true;
      p.remaining = Math.ceil(crops.mash.grow / b.level);
    } else p.seeking = true;
  } else if (b.kind === "pond" && !p.fry) {
    p.fry = capacity(b);
    funds(s, "seed", rules.fryCost * p.fry);
    p.inputCost = { gold: rules.fryCost * p.fry };
  } else if (special(b.kind)) {
    const item = b.kind === "pier" ? "gear" : "feed";
    const used = b.kind === "pier" ? 1 : p.fry || 1;
    s[item] -= used;
    p.inputCost = { ...p.inputCost, [item]: used };
    p.remaining = Math.ceil(methods[b.kind].ticks / b.level);
    delete p.requestUntil;
    fulfil(s, siteKey(b));
  }
  return "";
}
export function releaseParents(s: State, b: Structure) {
  const p = b.batch;
  if (!p || (!p.paused && !p.sendAll)) return;
  for (const u of s.units) if (u.ranch === b.tile) delete u.ranch;
  if (p.parent && !p.remaining) {
    [p.parent.x, p.parent.y] = point(b.tile);
    s.units.push(p.parent);
    delete p.parent;
  }
}
export function growVillage(s: State, production = 1) {
  if (!s.advanced) return;
  for (const b of s.sites) {
    const p = b.batch;
    if (!p || !p.remaining) continue;
    p.remaining = Math.max(0, p.remaining - production);
    if (p.remaining) continue;
    if (p.nursery) {
      delete p.nursery;
      const [x, y] = point(b.tile);
      p.parent = newAlly(s, "mash", x, y, p.inputCost);
      delete p.inputCost;
      recordProduction(s, "mash");
      releaseParents(s, b);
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
    if (p.inputCost) {
      p.readyCost = p.inputCost;
      p.batchSize = p.ready.length;
      delete p.inputCost;
    }
    for (const species of p.ready) recordProduction(s, species);
    releaseParents(s, b);
  }
}
export function villageCommand(s: State, a: VillageAction, offline = false) {
  if (a.type === "advance") return unlockSkill(s, "village");
  if (!s.advanced) return "生き物の里へ進化してください";
  if (a.type === "study")
    return special(a.method)
      ? unlockSkill(s, a.method)
      : "施設研究を確認してください";
  const b = s.sites.find((b) => b.tile === a.tile);
  if (!b?.batch) return "対象施設がありません";
  if (a.type === "productionPriority") {
    if (!priorities.includes(a.priority)) return "優先度を確認してください";
    b.batch.priority = a.priority;
    return "";
  }
  if (a.type === "parentMode") {
    if (b.kind !== "ranch" || typeof a.sendAll !== "boolean")
      return "牧場を選んでください";
    b.batch.sendAll = a.sendAll;
    if (a.sendAll) b.batch.seeking = false;
    releaseParents(s, b);
    return "";
  }
  if (a.type === "pauseSite") {
    b.batch.paused = !b.batch.paused;
    if (b.batch.paused) {
      delete b.batch.requestUntil;
      fulfil(s, siteKey(b));
      releaseParents(s, b);
    }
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
  return produce(s, b, !!a.automatic, offline);
}
