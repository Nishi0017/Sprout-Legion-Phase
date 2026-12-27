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
  const staffed = (kind: Structure["kind"]) =>
    s.workers.some((w) => w.job === kind);
  for (const b of s.sites) {
    if (!b.batch || b.batch.paused) continue;
    const automatic =
      (b.kind === "ranch" || b.kind === "pier" || b.kind === "pond") &&
      staffed(b.kind);
    if (!automatic) continue;
    const inputs = siteDemand(b);
    if (Object.keys(inputs).length)
      result.push({
        id: siteKey(b),
        priority: b.batch.priority ?? "normal",
        inputs,
      });
  }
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
        : !staffed(b.kind) && (f.requestUntil ?? 0) <= s.clock)
    )
      continue;
    let inputs: Inputs = factoryRecipes[f.recipe].inputs;
    const needsParts = s.lab.parts < (inputs.parts ?? 0);
    const needsFluid = s.lab.fluid < (inputs.fluid ?? 0);
    const deferred = needsParts || needsFluid;
    if (deferred) {
      const supplying = (recipe: "parts" | "fluid") =>
        s.sites.some(
          (site) =>
            site.kind === "processor" &&
            site.factory?.recipe === recipe &&
            (!site.factory.paused || site.factory.cycle),
        );
      if (
        (needsParts && !supplying("parts")) ||
        (needsFluid && !supplying("fluid"))
      )
        continue;
      // Leave raw material free for the upstream processor.
      inputs = { ...inputs };
      delete inputs.stock;
    }
    result.push({
      id: siteKey(b),
      priority: f.priority,
      inputs,
      durable: true,
      deferred,
    });
  }
  return result;
}

const cache = new WeakMap<
  State,
  { clock: number; rows: Map<string, Assignment>; total: Inputs }
>();
// In a basic-only shortage, requests are durable and every input is raw
// stock. While no stock arrives, the same eligible factories keep the same
// queue positions and zero allocation. Track eligibility before reusing it.
const basicShortages = new WeakMap<
  State,
  {
    queue: Logistics["queue"];
    requests: { site: Structure; priority: Priority }[];
    allocation: NonNullable<ReturnType<typeof cache.get>>;
  }
>();

function basicEligible(s: State, site: Structure) {
  const f = site.factory;
  return (
    f &&
    isBasicRecipe(f.recipe) &&
    !f.paused &&
    !f.cycle &&
    s[f.recipe] + basicProcessing[f.recipe].quantity <= materialLimits[f.recipe]
  );
}

function sameBasicShortage(
  s: State,
  previous: NonNullable<ReturnType<typeof basicShortages.get>>,
) {
  if (s.stock !== 0 || s.logistics.queue !== previous.queue) return false;
  let index = 0;
  for (const site of s.sites) {
    if (site.batch || (site.factory && !isBasicRecipe(site.factory.recipe)))
      return false;
    if (!basicEligible(s, site)) continue;
    const known = previous.requests[index++];
    if (known?.site !== site || known.priority !== site.factory?.priority)
      return false;
  }
  return index === previous.requests.length;
}

export const invalidateAllocation = (s: State) => {
  cache.delete(s);
  basicShortages.delete(s);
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
  const ranked =
    requests.length < 2
      ? requests
      : requests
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
  const previous = basicShortages.get(s);
  if (previous && sameBasicShortage(s, previous)) {
    previous.allocation.clock = s.clock;
    cache.set(s, previous.allocation);
    return;
  }
  if (previous) basicShortages.delete(s);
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
  const allocation = allocate(s, requests);
  const { rows } = allocation;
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
  if (
    s.stock === 0 &&
    s.sites.every(
      (site) =>
        !site.batch && (!site.factory || isBasicRecipe(site.factory.recipe)),
    )
  ) {
    basicShortages.set(s, {
      queue,
      requests: s.sites
        .filter((site) => basicEligible(s, site))
        .map((site) => ({ site, priority: site.factory!.priority })),
      allocation,
    });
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
