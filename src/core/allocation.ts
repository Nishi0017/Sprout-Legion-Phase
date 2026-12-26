import {
  basicProcessing,
  factoryRecipes,
  isBasicRecipe,
  isFactory,
} from "../content/factories";
import { transitMaterials } from "./estate";
import { labRules } from "../content/life";
import type { State } from "./game";
import type { Structure } from "./estate";
import {
  changeMaterial,
  materialCount,
  materialLimits,
  saleLots,
  type Material,
} from "./materials";
import { funds } from "./statistics";

export const priorities = ["high", "normal", "low"] as const;
export type Priority = (typeof priorities)[number];
const priorityOffset = { high: 50, normal: 0, low: -50 };
const leaseTicks = 300;
const retryTicks = 50;
type Ingredient = Material | "slimeSoul";
type Inputs = Partial<Record<Ingredient, number>>;
type Demand = {
  id: string;
  inputs: Inputs;
  priority: Priority;
  durable?: boolean;
  deferred?: boolean;
};
type Assignment = {
  need: Inputs;
  held: Inputs;
  granted: boolean;
  waiting: boolean;
};

export type Logistics = {
  minimum: Partial<Record<Material, number>>;
  auto: Partial<Record<Exclude<Material, "stock">, boolean>>;
  queue: Record<
    string,
    { since: number; partial?: number; progress?: number; retry?: number }
  >;
};
export function logistics(): Logistics {
  return {
    minimum: { stock: labRules.keep },
    auto: {},
    queue: {},
  };
}
export const siteKey = (b: Structure) => "site:" + b.tile;

export function siteDemand(b: Structure): Inputs {
  const p = b.batch;
  if (!p || p.ready.length || p.remaining) return {};
  if (b.kind === "ranch" && !p.parent) return {};
  if (b.kind === "pond" && !p.fry) return {};
  const key = b.kind === "pier" ? "gear" : "feed";
  const amount = b.kind === "pier" ? 1 : p.fry || 1;
  return { [key]: amount };
}

function count(s: State, key: Ingredient) {
  return key === "slimeSoul" ? s.souls.slime : materialCount(s, key);
}
const entries = (inputs: Inputs) =>
  Object.entries(inputs) as [Ingredient, number][];

function demands(s: State) {
  const result: Demand[] = [];
  const staffed = new Set(s.workers.map((w) => w.job));
  for (const b of s.sites) {
    if (!b.batch || b.batch.paused) continue;
    const automatic =
      (b.kind === "ranch" || b.kind === "pier" || b.kind === "pond") &&
      staffed.has(b.kind);
    if (!automatic) continue;
    const inputs = siteDemand(b);
    if (Object.keys(inputs).length)
      result.push({
        id: siteKey(b),
        priority: b.batch.priority ?? "normal",
        inputs,
      });
  }
  const processors = new Set(
    s.sites.flatMap((b) =>
      b.kind === "processor" &&
      b.factory &&
      (!b.factory.paused || b.factory.cycle)
        ? [b.factory.recipe]
        : [],
    ),
  );
  for (const b of s.sites) {
    const f = b.factory;
    if (
      !f ||
      !isFactory(b.kind) ||
      f.paused ||
      f.cycle ||
      (isBasicRecipe(f.recipe)
        ? materialCount(s, f.recipe) + basicProcessing[f.recipe].quantity >
          materialLimits[f.recipe]
        : !staffed.has(b.kind) && (f.requestUntil ?? 0) <= s.clock)
    )
      continue;
    const inputs: Inputs = { ...factoryRecipes[f.recipe].inputs };
    const missing = (["parts", "fluid"] as const).filter(
      (key) => s.lab[key] < (inputs[key] ?? 0),
    );
    if (missing.some((key) => !processors.has(key))) continue;
    // Leave raw material free for the upstream processor while accumulating its output.
    if (missing.length) delete inputs.stock;
    result.push({
      id: siteKey(b),
      priority: f.priority,
      inputs,
      durable: true,
      deferred: !!missing.length,
    });
  }
  return result;
}

const cache = new WeakMap<
  State,
  { clock: number; rows: Map<string, Assignment>; total: Inputs }
>();
export const invalidateAllocation = (s: State) => {
  cache.delete(s);
};

function allocate(s: State, requests: Demand[]) {
  const rows = new Map<string, Assignment>();
  const total: Inputs = {};
  const protectedKeys = new Set<Ingredient>();
  const supplyOnHand =
    s.sortieStopped &&
    (s.stock > 0 || transitMaterials(s) > 0 || s.drops.some((d) => !d.soul));
  const basicSuppliers = s.sortieStopped
    ? new Set(
        s.sites.flatMap(({ factory }) =>
          factory &&
          isBasicRecipe(factory.recipe) &&
          (factory.cycle || (!factory.paused && supplyOnHand))
            ? [factory.recipe]
            : [],
        ),
      )
    : undefined;
  const ranked = requests
    .slice()
    .sort(
      (a, b) =>
        (s.logistics.queue[a.id]?.since ?? s.clock) -
          priorityOffset[a.priority] -
          ((s.logistics.queue[b.id]?.since ?? s.clock) -
            priorityOffset[b.priority]) || a.id.localeCompare(b.id),
    );
  for (const request of ranked) {
    const { id, inputs } = request;
    const needs = entries(inputs).filter(([, n]) => n > 0);
    const row: Assignment = {
      need: inputs,
      held: {},
      granted: false,
      waiting: false,
    };
    rows.set(id, row);
    if (
      !needs.length ||
      needs.some(([key, n]) => key !== "slimeSoul" && n > materialLimits[key])
    )
      continue;
    const complete =
      !request.deferred &&
      needs.every(([key, n]) => count(s, key) - (total[key] ?? 0) >= n);
    if (!complete && needs.some(([key]) => protectedKeys.has(key))) {
      row.waiting = true;
      continue;
    }
    if (
      !complete &&
      !request.durable &&
      s.sortieStopped &&
      needs.some(
        ([key, n]) =>
          (key === "slimeSoul" && n > s.souls.slime) ||
          ((key === "feed" || key === "gear") &&
            !basicSuppliers?.has(key) &&
            n > s[key]) ||
          (key === "stock" &&
            n > s.stock &&
            !transitMaterials(s) &&
            !s.drops.some((d) => !d.soul)),
      )
    )
      continue;
    const queued = s.logistics.queue[id];
    if (
      !complete &&
      !request.durable &&
      ((queued?.retry ?? 0) > s.clock ||
        (queued?.partial !== undefined &&
          s.clock - queued.partial >= leaseTicks))
    )
      continue;
    for (const [key, n] of needs) {
      if (!complete) protectedKeys.add(key);
      const held = Math.min(n, Math.max(0, count(s, key) - (total[key] ?? 0)));
      row.held[key] = held;
      total[key] = (total[key] ?? 0) + held;
    }
    row.granted = complete;
    row.waiting = !complete;
  }
  const result = { clock: s.clock, rows, total };
  cache.set(s, result);
  return result;
}

export function allocations(s: State) {
  const saved = cache.get(s);
  return saved?.clock === s.clock ? saved : allocate(s, demands(s));
}

export function syncAllocation(s: State) {
  if (!s.advanced) return;
  const requests = demands(s);
  const queue = s.logistics.queue;
  const ids = new Set(requests.map((r) => r.id));
  for (const key of Object.keys(queue)) if (!ids.has(key)) delete queue[key];
  for (const { id, durable } of requests) {
    const q = (queue[id] ??= { since: s.clock });
    if (
      !durable &&
      q.partial !== undefined &&
      s.clock - q.partial >= leaseTicks
    ) {
      delete q.partial;
      delete q.progress;
      q.since = s.clock;
      q.retry = s.clock + retryTicks;
    }
  }
  const { rows } = allocate(s, requests);
  for (const [id, row] of rows) {
    const q = queue[id];
    if (row.waiting && Object.keys(row.held).length) {
      const progress = entries(row.held).reduce((sum, [, n]) => sum + n, 0);
      if (q.partial === undefined || progress > (q.progress ?? 0)) {
        q.partial = s.clock;
        q.progress = progress;
      }
    } else {
      delete q.partial;
      delete q.progress;
    }
  }
}

export function freeIngredient(s: State, key: Ingredient, owner?: string) {
  if (!s.advanced) return count(s, key);
  const { rows, total } = allocations(s);
  return (
    count(s, key) -
    (total[key] ?? 0) +
    (owner ? (rows.get(owner)?.held[key] ?? 0) : 0)
  );
}

export function allowedInputs(s: State, inputs: Inputs, owner: string) {
  const row = allocations(s).rows.get(owner);
  if (row && !row.granted) return false;
  return entries(inputs).every(
    ([key, n]) => freeIngredient(s, key, owner) >= n,
  );
}

export function fulfil(s: State, owner: string) {
  delete s.logistics.queue[owner];
  invalidateAllocation(s);
}

export const autoSelling = (s: State, material: Material) =>
  material === "stock" ? s.lab.auto : !!s.logistics.auto[material];

export function sellMaterial(s: State, material: Material, automatic = false) {
  const { total } = allocations(s);
  const floor = Math.max(
    total[material] ?? 0,
    automatic ? (s.logistics.minimum[material] ?? 0) : 0,
  );
  const lot = saleLots[material];
  const sold = Math.floor((materialCount(s, material) - floor) / lot.qty);
  if (sold <= 0) return false;
  changeMaterial(s, material, -sold * lot.qty);
  funds(s, "sale", BigInt(sold) * BigInt(lot.gold));
  invalidateAllocation(s);
  return true;
}
