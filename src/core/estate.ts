import {
  collect,
  collectionFull,
  distance,
  type Drop,
  type Position,
} from "./drops";
import { funds } from "./statistics";
import { lab } from "./life";
import { batch, type Batch } from "./village";
import { special } from "../content/rules";
import { escalatingCost, goldValue, type Gold } from "./gold";
import {
  buildings,
  type Building,
  type Crop,
  economy as rule,
  housing,
  plots,
  priceGrowth,
  roads,
  upgrades,
} from "../content/rules";
import type { State, Unit } from "./game";
import { adjacent, release, routeTo, duration } from "./workers";
export type Structure = {
  batch?: Batch;
  tile: number;
  kind: Building;
  level: number;
};
export type Management =
  | { type: "build"; tile: number; kind: Building }
  | { type: "move"; tile: number; to: number }
  | { type: "remove" | "level"; tile: number }
  | { type: "land" }
  | { type: "sell" }
  | { type: "hireCollector" }
  | { type: "fireCollector" }
  | { type: "upgrade"; key: keyof typeof upgrades }
  | { type: "reserve"; index: number; crop: Crop; count: number };
export function estate() {
  const sites: Structure[] = [{ tile: 14, kind: "store", level: 1 }];
  for (const tile of roads) sites.push({ tile, kind: "road", level: 1 });
  for (const [x, y] of plots)
    sites.push({ tile: x + y * 8, kind: "bed", level: 1 });
  return {
    sites,
    lots: 1,
    revision: 0,
    power: 0,
    longevity: 0,
    stock: 0,
    collector: false,
    haul: 0,
    drops: [] as Drop[],
    fallen: 0,
    lab: lab(),
    souls: {
      fairy: 0,
      forge: 0,
      mist: 0,
      queen: 0,
      boar: 0,
      turtle: 0,
      fin: 0,
      koi: 0,
      slime: 0,
      mash: 0,
      thorn: 0,
    },
    cart: {
      tile: rule.exit,
      load: 0,
      progress: 0,
      next: rule.exit,
      field: null as Position | null,
    },
    held: [] as Unit[],
  };
}
export function bed(tile: number) {
  return {
    tile,
    plan: "slime" as Crop,
    crop: "slime" as Crop,
    stage: "empty" as "empty" | "seed" | "wet" | "ready",
    left: 0,
    growth: 0,
    emergency: false,
    targets: { slime: 0, mash: 0, thorn: 0 },
  };
}
export const point = (tile: number) => [tile % 8, Math.floor(tile / 8)];
export const level = (s: State, kind: Building) =>
  s.sites.reduce((n, b) => n + (b.kind === kind ? b.level : 0), 0);
export const beds = (s: State) => level(s, "house") * housing.beds;
export function buildCost(s: State, kind: Building) {
  const count = s.sites.filter((b) => b.kind === kind).length;
  if (kind === "house" && !count) return housing.firstCost;
  // Keep the introductory stock of four beds and routine roads affordable.
  const starter = kind === "bed" ? 5 : kind === "house" ? 1 : 0;
  return escalatingCost(
    buildings[kind].cost,
    priceGrowth.building,
    kind === "road" ? 0 : count - starter,
  );
}
export const price = (s: State) =>
  escalatingCost(rule.land, priceGrowth.land, s.lots - 1);
export const buildingUpgradeCost = (site: Structure) =>
  escalatingCost(
    buildings[site.kind].cost,
    priceGrowth.upgrade,
    site.level - 1,
  );
export const stockLimit = (s: State) => level(s, "store") * rule.storage;
export const holdLimit = (s: State) => level(s, "store") * rule.held;
export function entrance(s: State) {
  const house = s.sites.find((b) => b.kind === "house");
  return house
    ? (adjacent(house.tile, s.lots).find((n) => !s.blocked.includes(n)) ??
        rule.exit)
    : rule.exit;
}
export function wants(s: State, index: number) {
  const p = s.plots[index];
  return (
    !p.emergency &&
    s.held.filter((u) => u.home === p.tile && u.crop === p.crop).length <
      p.targets[p.crop]
  );
}
export function space(s: State, index: number) {
  if (wants(s, index))
    return s.held.length < holdLimit(s)
      ? ""
      : "取り置き満杯。倉庫を強化してください";
  return "";
}
export const residents = (s: State) => s.workers.length + Number(s.collector);

export function layout(s: State, legacyHousing = false) {
  s.blocked = s.sites.filter((b) => b.kind !== "road").map((b) => b.tile);
  if (!s.plots.length) return "畑を1つ残してください";
  if (beds(s) < (legacyHousing ? s.workers.length : residents(s)))
    return "雇用人数が住宅定員を超えます";
  if (stockLimit(s) < s.stock + s.cart.load || holdLimit(s) < s.held.length)
    return "倉庫の空きが足りません";
  const seen = new Set([rule.exit]),
    open = [rule.exit];
  for (const n of open)
    for (const tile of adjacent(n, s.lots)) {
      if (!seen.has(tile) && !s.blocked.includes(tile)) {
        seen.add(tile);
        open.push(tile);
      }
    }
  if (
    seen.size + s.blocked.length !== s.lots * 64 ||
    s.blocked.some((n) => !adjacent(n, s.lots).some((t) => seen.has(t)))
  )
    return "門への通路を確保してください";
  for (const w of [...s.workers, s.cart])
    if (!seen.has(w.tile) || (w.progress && !seen.has(w.next)))
      return "移動中の道は空けてください";
  for (const w of s.workers) release(w);
  s.revision++;
  return "";
}
export const upgradeCost = (s: State, key: keyof typeof upgrades) =>
  escalatingCost(upgrades[key].cost, priceGrowth.upgrade, s[key]);

export function manage(s: State, a: Management): string {
  const money = goldValue(s.money);
  if (a.type === "hireCollector") {
    if (s.collector) return "回収係は雇用済みです";
    if (!beds(s)) return "先に住宅を建設してください";
    if (residents(s) >= beds(s)) return "住宅が満員です";
    if (money < rule.collectorCost) return "雇用資金が不足しています";
    funds(s, "hire", rule.collectorCost);
    s.collector = true;
    return "";
  }
  if (a.type === "fireCollector") {
    s.collector = false;
    unloadCart(s);
    return "";
  }
  if (a.type === "sell") {
    const qty = s.stock;
    if (!qty) return "売却できる素材がありません";
    funds(s, "sale", qty * rule.sale);
    s.stock = 0;
    return "";
  }
  if (a.type === "upgrade") {
    if (!Object.hasOwn(upgrades, a.key) || s[a.key] >= rule.maxLevel)
      return "研究上限です";
    const cost = upgradeCost(s, a.key);
    if (money < goldValue(cost)) return "研究資金が不足しています";
    funds(s, "research", cost);
    s[a.key]++;
    return "";
  }
  if (a.type === "reserve") {
    const p = s.plots[a.index];
    if (
      !p ||
      !s.unlocked.includes(a.crop) ||
      !Number.isSafeInteger(a.count) ||
      a.count < 0 ||
      a.count > holdLimit(s)
    )
      return "取り置き目標が範囲外です";
    const extra = s.held
      .filter((u) => u.home === p.tile && u.crop === a.crop)
      .slice(a.count);
    p.targets[a.crop] = a.count;
    s.held = s.held.filter((u) => !extra.includes(u));
    s.units.push(...extra);
    return "";
  }
  return changeLayout(s, a, true);
}

type LayoutAction = Extract<
  Management,
  { type: "build" | "move" | "remove" | "level" | "land" }
>;
export type Placement = Extract<LayoutAction, { type: "build" | "move" }>;

export function placementError(s: State, action: Placement) {
  return changeLayout(s, action, false);
}

function changeLayout(s: State, a: LayoutAction, commit: boolean): string {
  const money = goldValue(s.money);
  // Validate a complete candidate layout before cancelling reservations or charging.
  const next = {
    ...s,
    ...structuredClone({
      sites: s.sites,
      plots: s.plots,
      held: s.held,
      workers: s.workers,
    }),
    stats: commit ? structuredClone(s.stats) : s.stats,
  };
  let cost: Gold = 0;
  if (a.type === "land") {
    if (s.lots >= rule.maxLots) return "拡張上限です";
    cost = price(s);
    next.lots++;
  } else {
    const site = next.sites.find((b) => b.tile === a.tile);
    const vacant = (n: number) =>
      Number.isInteger(n) &&
      n >= 0 &&
      n < s.lots * 64 &&
      n !== rule.exit &&
      !next.sites.some((b) => b.tile === n);
    if (a.type === "build") {
      if (!vacant(a.tile) || !Object.hasOwn(buildings, a.kind))
        return "ここには建設できません";
      if (special(a.kind) && !s.studies.includes(a.kind))
        return "施設研究が必要です";
      cost = buildCost(s, a.kind);
      next.sites.push({
        kind: a.kind,
        tile: a.tile,
        level: 1,
        ...(special(a.kind) ? { batch: batch() } : {}),
      });
      if (a.kind === "bed") next.plots.push(bed(a.tile));
    } else {
      if (!site) return "施設を選択してください";
      const p = next.plots.find((p) => p.tile === a.tile);
      if (a.type === "level") {
        if (site.level >= rule.maxLevel) return "最大レベルです";
        cost = buildingUpgradeCost(site);
        site.level++;
      } else if (a.type === "move") {
        if (!vacant(a.to)) return "移動先が使えません";
        site.tile = a.to;
        if (p) {
          p.tile = a.to;
          for (const u of next.held)
            if (u.home === a.tile) {
              u.home = a.to;
              [u.x, u.y] = point(a.to);
            }
        }
      } else {
        if (
          p &&
          (p.stage !== "empty" || next.held.some((u) => u.home === p.tile))
        )
          return "収穫と取り置き解除が必要です";
        if (
          site.batch &&
          (site.batch.parent ||
            site.batch.remaining ||
            site.batch.ready.length ||
            site.batch.fry)
        )
          return "育成・出撃・親の返却を終えてください";
        next.plots = next.plots.filter((q) => q !== p);
        next.sites = next.sites.filter((b) => b !== site);
      }
    }
  }
  if (money < goldValue(cost)) return "資金が不足しています";
  const error = layout(next);
  if (error) return error;
  if (commit) {
    funds(next, a.type === "land" ? "land" : "construction", cost);
    Object.assign(s, next);
  }
  return "";
}
const [gateX, gateY] = point(rule.exit);
const cartGate = { x: gateX, y: gateY };

function sweep(s: State) {
  const c = s.cart;
  const from = c.field ?? cartGate;
  let target: Drop | undefined;
  if (!collectionFull(s) && c.load < cartCapacity(s)) {
    for (const item of s.drops) {
      if (!target || distance(from, item) < distance(from, target))
        target = item;
    }
  }
  if (!target && !c.field) return;
  const to = target ?? cartGate;
  const length = distance(from, to);
  if (length > rule.cartFieldSpeed) {
    const step = rule.cartFieldSpeed / length;
    c.field = {
      x: from.x + (to.x - from.x) * step,
      y: from.y + (to.y - from.y) * step,
    };
  } else if (target) {
    c.field = { x: target.x, y: target.y };
    collect(s, target.id, true);
  } else c.field = null;
}

export const cartCapacity = (s: State) => 1 + s.haul;
export const cartDuration = (tile: number, s: State) =>
  Math.ceil(duration(tile, s) * 1.5);

function unloadCart(s: State) {
  s.stock += s.cart.load;
  s.cart.load = 0;
}
export function transport(s: State) {
  const c = s.cart;
  if (!s.collector) {
    if (c.load) unloadCart(s);
    return;
  }
  const full = s.stock >= stockLimit(s);
  if (c.progress) {
    if (++c.progress >= cartDuration(c.next, s)) {
      c.tile = c.next;
      c.progress = 0;
    }
    return;
  }
  if (c.tile === rule.exit && (c.field || (!c.load && s.drops.length))) {
    sweep(s);
    return;
  }
  if (!c.load && c.tile === rule.exit) return;
  const goals =
    c.load && !full
      ? s.sites
          .filter((b) => b.kind === "store")
          .flatMap((b) => adjacent(b.tile, s.lots))
      : [rule.exit];
  if (goals.includes(c.tile)) {
    unloadCart(s);
    return;
  }
  const next = routeTo(c.tile, goals, s.blocked, s)?.[0];
  if (next !== undefined) {
    c.next = next;
    c.progress = 1;
  }
}
