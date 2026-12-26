import { isFactory } from "../content/factories";
import { createFactory, factoryUnlocked, type Factory } from "./factories";
import { logistics, sellMaterial } from "./allocation";
import { materials, type Material } from "./materials";
import { receiveMaterial } from "./materials";
import { createMine, type Mine } from "./mine";
import { discountedCost } from "./renown";
import { collect, distance, type Drop, type Position } from "./drops";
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
import { adjacent, release, routeTo, duration, hirePrice } from "./workers";
export type Structure = {
  batch?: Batch;
  mine?: Mine;
  factory?: Factory;
  tile: number;
  kind: Building;
  level: number;
};
export type Management =
  | { type: "build"; tile: number; kind: Building }
  | { type: "move"; tile: number; to: number }
  | { type: "remove" | "level"; tile: number }
  | { type: "land" }
  | { type: "sell"; material?: Material }
  | {
      type: "saleSetting";
      material: Material;
      enabled: boolean;
      minimum: number;
    }
  | { type: "hireCollector" }
  | { type: "fireCollector"; index?: number }
  | { type: "upgrade"; key: keyof typeof upgrades }
  | { type: "reserve"; index: number; crop: Crop; count: number };
export type Cart = {
  tile: number;
  load: number;
  progress: number;
  next: number;
  field: Position | null;
  target?: number;
};
const newCart = (): Cart => ({
  tile: rule.exit,
  load: 0,
  progress: 0,
  next: rule.exit,
  field: null,
});
export const activeCarts = (s: State) =>
  s.collector ? [s.cart, ...s.extraCarts] : [];
export const collectorCount = (s: State) =>
  Number(s.collector) + s.extraCarts.length;
export const transitMaterials = (s: State) =>
  s.extraCarts.reduce((sum, c) => sum + c.load, s.cart.load);

export function estate() {
  const sites: Structure[] = [{ tile: 14, kind: "store", level: 1 }];
  for (const tile of roads) sites.push({ tile, kind: "road", level: 1 });
  for (const [x, y] of plots)
    sites.push({ tile: x + y * 8, kind: "bed", level: 1 });
  return {
    sites,
    logistics: logistics(),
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
    cart: newCart(),
    extraCarts: [] as Cart[],
    held: [] as Unit[],
  };
}
export function bed(tile: number): {
  tile: number;
  plan: Crop;
  crop: Crop;
  stage: "empty" | "seed" | "wet" | "ready";
  left: number;
  growth: number;
  emergency: boolean;
  seedCost?: number;
  targets: Record<Crop, number>;
} {
  return {
    tile,
    plan: "slime",
    crop: "slime",
    stage: "empty",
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
  if (kind === "house" && !count)
    return discountedCost(s, housing.firstCost, "construction");
  // Keep the introductory stock of four beds and routine roads affordable.
  const starter = kind === "bed" ? 5 : kind === "house" ? 1 : 0;
  return discountedCost(
    s,
    escalatingCost(
      buildings[kind].cost,
      priceGrowth.building,
      kind === "road" ? 0 : count - starter,
    ),
    "construction",
  );
}
export const price = (s: State) =>
  escalatingCost(rule.land, priceGrowth.land, s.lots - 1);
export const buildingUpgradeCost = (s: State, site: Structure) =>
  discountedCost(
    s,
    escalatingCost(
      buildings[site.kind].cost,
      priceGrowth.upgrade,
      site.level - 1,
    ),
    "construction",
  );
export const collectorCost = (s: State) =>
  discountedCost(s, hirePrice(rule.collectorCost, collectorCount(s)), "hire");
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
export const residents = (s: State) => s.workers.length + collectorCount(s);

export function layout(s: State, legacyHousing = false) {
  s.blocked = s.sites.filter((b) => b.kind !== "road").map((b) => b.tile);
  if (!s.plots.length) return "畑を1つ残してください";
  if (beds(s) < (legacyHousing ? s.workers.length : residents(s)))
    return "雇用人数が住宅定員を超えます";
  if (holdLimit(s) < s.held.length) return "倉庫の空きが足りません";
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
  for (const w of [...s.workers, s.cart, ...s.extraCarts])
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
    if (!beds(s)) return "先に住宅を建設してください";
    if (residents(s) >= beds(s)) return "住宅が満員です";
    const cost = collectorCost(s);
    if (money < goldValue(cost)) return "雇用資金が不足しています";
    funds(s, "hire", cost);
    if (s.collector) s.extraCarts.push(newCart());
    else s.collector = true;
    return "";
  }
  if (a.type === "fireCollector") {
    const index = a.index ?? 0;
    const cart = index === 0 ? s.cart : s.extraCarts[index - 1];
    if (!cart || !s.collector || !Number.isSafeInteger(index) || index < 0)
      return "回収係が見つかりません";
    unloadCart(s, cart);
    if (index === 0) {
      const next = s.extraCarts.shift();
      s.collector = !!next;
      s.cart = next ?? newCart();
    } else s.extraCarts.splice(index - 1, 1);
    return "";
  }
  if (a.type === "sell") {
    const material = a.material ?? "stock";
    if (!materials.includes(material) || !sellMaterial(s, material))
      return "売却できる素材がありません";
    return "";
  }
  if (a.type === "saleSetting") {
    if (
      !materials.includes(a.material) ||
      !Number.isSafeInteger(a.minimum) ||
      a.minimum < 0 ||
      typeof a.enabled !== "boolean"
    )
      return "販売設定を確認してください";
    s.logistics.minimum[a.material] = a.minimum;
    if (a.material === "stock") s.lab.auto = a.enabled;
    else s.logistics.auto[a.material] = a.enabled;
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
      if (a.kind === "mine" && !s.best) return "採掘所は初勝利後に解放されます";
      if (isFactory(a.kind) && !factoryUnlocked(s, a.kind))
        return "施設が未解放です";
      if (special(a.kind) && !s.studies.includes(a.kind))
        return "施設研究が必要です";
      cost = buildCost(s, a.kind);
      next.sites.push({
        kind: a.kind,
        tile: a.tile,
        level: 1,
        ...(isFactory(a.kind)
          ? { factory: createFactory(a.kind, s.lab.era) }
          : {}),
        ...(a.kind === "mine" ? { mine: createMine(1) } : {}),
        ...(special(a.kind) ? { batch: batch() } : {}),
      });
      if (a.kind === "bed") next.plots.push(bed(a.tile));
    } else {
      if (!site) return "施設を選択してください";
      const p = next.plots.find((p) => p.tile === a.tile);
      if (a.type === "level") {
        if (site.level >= rule.maxLevel) return "最大レベルです";
        cost = buildingUpgradeCost(s, site);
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
        if (site.factory?.cycle)
          return "生産と受け取りが終わってから撤去してください";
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
    if (a.type === "move")
      for (const u of s.units) if (u.ranch === a.tile) u.ranch = a.to;
    Object.assign(s, next);
  }
  return "";
}
const [gateX, gateY] = point(rule.exit);
const cartGate = { x: gateX, y: gateY };

function sweep(s: State, c: Cart, reserved: Set<number>) {
  const from = c.field ?? cartGate;
  let target: Drop | undefined;
  if (c.load < cartCapacity(s)) {
    if (c.target !== undefined)
      target = s.drops.find(
        (d) => d.id === c.target && d.soul === null && d.expires > s.clock,
      );
    if (!target) {
      let nearest = Infinity;
      for (const item of s.drops) {
        if (item.soul || item.expires <= s.clock || reserved.has(item.id))
          continue;
        const gap = distance(from, item);
        if (gap >= nearest) continue;
        nearest = gap;
        target = item;
      }
      if (target) reserved.add(target.id);
    }
  }
  if (target) c.target = target.id;
  else delete c.target;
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
    collect(s, target.id, c);
    delete c.target;
  } else c.field = null;
}

export const cartCapacity = (s: State) => 1 + s.haul;
export const cartDuration = (tile: number, s: State) =>
  Math.ceil(duration(tile, s) * 1.5);

function unloadCart(s: State, c: Cart) {
  receiveMaterial(s, "stock", c.load);
  c.load = 0;
}

export function transport(s: State) {
  if (!s.collector) {
    if (s.cart.load) unloadCart(s, s.cart);
    return;
  }
  const carts = activeCarts(s);
  const reserved = new Set(
    carts.flatMap((c) => (c.target === undefined ? [] : [c.target])),
  );
  for (const c of carts) {
    if (c.progress) {
      if (++c.progress >= cartDuration(c.next, s)) {
        c.tile = c.next;
        c.progress = 0;
      }
      continue;
    }
    if (c.tile === rule.exit && (c.field || (!c.load && s.drops.length))) {
      sweep(s, c, reserved);
      continue;
    }
    if (!c.load && c.tile === rule.exit) continue;
    const goals = c.load
      ? s.sites
          .filter((b) => b.kind === "store")
          .flatMap((b) => adjacent(b.tile, s.lots))
      : [rule.exit];
    if (goals.includes(c.tile)) {
      unloadCart(s, c);
      continue;
    }
    const next = routeTo(c.tile, goals, s.blocked, s)?.[0];
    if (next !== undefined) {
      c.next = next;
      c.progress = 1;
    }
  }
}
