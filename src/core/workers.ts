import { factories, isBasicRecipe, isFactory } from "../content/factories";
import { factoryBlock } from "./factories";
import { discountedCost } from "./renown";
import {
  purchasesPaused,
  hasReinforcements,
  preservesProductionFunds,
} from "./recovery";
import { farmManager, methods, priceGrowth, special } from "../content/rules";
import { nurseryNeeded, parentSeed, shortage } from "./village";
import { housing, jobs, roads, plots, farm, crops } from "../content/rules";
import { space } from "./estate";
import type { State, Job, Tool } from "./game";
import { hasSkill } from "./skills";
import { goldValue } from "./gold";

export type Worker = {
  id: number;
  job: Job;
  tile: number;
  next: number;
  progress: number;
  route: number[];
  target: number | null;
  work: number;
  cursor: number;
  blocked: string;
};
export const facilityJob = (job: Job): job is Exclude<Job, Tool | "farmer"> =>
  special(job) || isFactory(job);

export function hireCost(s: State, job: Job) {
  const count = s.workers.filter((w) => w.job === job).length;
  const base = special(job)
    ? methods[job].wage
    : job === "farmer"
      ? farmManager.cost
      : isFactory(job)
        ? factories[job].wage
        : jobs[job].cost;
  return discountedCost(s, hirePrice(base, count), "hire");
}
export function hirePrice(base: number, numberHired: number) {
  const count = BigInt(numberHired);
  const introductory = count > 2n ? 2n : count;
  const numerator =
    BigInt(base) *
    housing.rate.numerator ** introductory *
    priceGrowth.hire ** (count - introductory);
  const denominator = housing.rate.denominator ** introductory;
  return (numerator + denominator - 1n) / denominator;
}

export const jobName = (job: Job) =>
  special(job)
    ? methods[job].job
    : job === "farmer"
      ? farmManager.name
      : isFactory(job)
        ? factories[job].job
        : jobs[job].name;

export function duration(tile: number, s?: State) {
  if (s) {
    const road = s.sites.find((b) => b.kind === "road" && b.tile === tile);
    const ticks = road ? 4 - road.level : housing.grassTicks;
    return Math.max(1, ticks - Number(hasSkill(s, "quickSteps")));
  }
  return roads.includes(tile) ? housing.roadTicks : housing.grassTicks;
}
export function adjacent(tile: number, lots = 1) {
  return [tile + 8, tile - 8, tile - 1, tile + 1].filter(
    (n) => n >= 0 && n < 64 * lots && Math.abs((n % 8) - (tile % 8)) <= 1,
  );
}
// Dijkstra on the purchased land. Route ends beside the bed.
export function path(start: number, index: number, blocked: number[]) {
  const [x, y] = plots[index];
  const goals = adjacent(y * 8 + x);
  return routeTo(start, goals, blocked);
}
const routesByMap = new WeakMap<
  State,
  {
    revision: number;
    layoutKey: string;
    quickSteps: boolean;
    routes: Map<string, number[] | null>;
  }
>();

export function routeTo(
  start: number,
  goals: number[],
  blocked: number[],
  s?: State,
) {
  if (!s || blocked !== s.blocked) return findRoute(start, goals, blocked, s);
  const layoutKey = s.lots + ":" + blocked.join(",");
  const quickSteps = hasSkill(s, "quickSteps");
  let cache = routesByMap.get(s);
  if (
    !cache ||
    cache.revision !== s.revision ||
    cache.layoutKey !== layoutKey ||
    cache.quickSteps !== quickSteps
  ) {
    cache = { revision: s.revision, layoutKey, quickSteps, routes: new Map() };
    routesByMap.set(s, cache);
  }
  const key = start + ":" + goals.join(",");
  const known = cache.routes.get(key);
  if (known !== undefined) return known && [...known];
  const route = findRoute(start, goals, blocked, s);
  if (cache.routes.size >= 256)
    cache.routes.delete(cache.routes.keys().next().value!);
  cache.routes.set(key, route);
  // Workers consume their routes with shift().
  return route && [...route];
}

function findRoute(
  start: number,
  goals: number[],
  blocked: number[],
  s?: State,
) {
  const costs = new Map([[start, 0]]);
  const open = [start],
    prev = new Map<number, number>();
  while (open.length) {
    open.sort((a, b) => costs.get(a)! - costs.get(b)!);
    let tile = open.shift()!;
    if (goals.includes(tile)) {
      const result: number[] = [];
      while (tile !== start) {
        result.unshift(tile);
        tile = prev.get(tile)!;
      }
      return result;
    }
    for (const n of adjacent(tile, s?.lots)) {
      if (blocked.includes(n)) continue;
      const cost = costs.get(tile)! + duration(n, s);
      if (cost >= (costs.get(n) ?? Infinity)) continue;
      costs.set(n, cost);
      prev.set(n, tile);
      if (!open.includes(n)) open.push(n);
    }
  }
  return null;
}
export function release(w: Worker) {
  w.target = null;
  w.work = 0;
  w.route = [];
  w.blocked = "";
}
export function plotTask(
  s: State,
  job: Tool | "farmer",
  index: number,
): Tool | undefined {
  const p = s.plots[index];
  if (!p) return;
  if (job !== "farmer") return p.stage === jobs[job].stage ? job : undefined;
  return (
    { empty: "plant", seed: "water", wet: undefined, ready: "harvest" } as const
  )[p.stage];
}
function pausesPurchase(s: State, w: Worker, index: number) {
  if (isFactory(w.job) || !purchasesPaused(s)) return false;
  if (!special(w.job)) return plotTask(s, w.job, index) === "plant";
  const site = s.sites[index - s.plots.length];
  if (w.job === "ranch" && site && nurseryNeeded(s, site)) return true;
  const batch = w.job === "pond" ? site?.batch : undefined;
  return !!batch && !batch.fry && !batch.remaining && !batch.ready.length;
}

const purchasePaused = "出撃待ちの自動購入停止";

function reserve(s: State, w: Worker, free: boolean, offline: boolean) {
  w.blocked = "";
  if (facilityJob(w.job)) {
    const kind = w.job;
    for (let j = 0; j < s.sites.length; j++) {
      const i = (w.cursor + j) % s.sites.length,
        b = s.sites[i],
        target = i + s.plots.length;
      if (
        b.kind !== kind ||
        (isFactory(kind)
          ? !b.factory ||
            isBasicRecipe(b.factory.recipe) ||
            b.factory.paused ||
            !!b.factory.cycle
          : !b.batch || b.batch.paused || !!b.batch.remaining) ||
        s.workers.some((other) => other.target === target)
      )
        continue;
      if (pausesPurchase(s, w, target)) {
        w.blocked = purchasePaused;
        continue;
      }
      const error = isFactory(kind)
        ? factoryBlock(s, b)
        : shortage(s, b, true, offline);
      if (error) {
        w.blocked = error;
        continue;
      }
      const route = routeTo(w.tile, adjacent(b.tile, s.lots), s.blocked, s);
      if (!route) {
        w.blocked = "到達不能";
        continue;
      }
      w.target = target;
      w.route = route;
      w.blocked = "";
      w.cursor = i + 1;
      return;
    }
    return;
  }
  const job = w.job;
  const parentNeeded = job === "farmer" && parentSeed(s);
  for (const preferred of job === "farmer"
    ? (["harvest", "water", "plant"] as const)
    : [job]) {
    for (let j = 0; j < s.plots.length; j++) {
      const i = (w.cursor + j) % s.plots.length,
        p = s.plots[i];
      if (
        plotTask(s, job, i) !== preferred ||
        s.workers.some((other) => other.target === i)
      )
        continue;
      if (preferred === "plant" && purchasesPaused(s) && !free) {
        w.blocked = purchasePaused;
        continue;
      }
      if (preferred === "plant" && !free) {
        const cost = crops[parentNeeded ? "mash" : p.plan].price;
        const fallback =
          offline && goldValue(s.money) >= 1n && !hasReinforcements(s);
        if (goldValue(s.money) < cost && !fallback) {
          w.blocked = "種代不足";
          continue;
        }
        if (offline && preservesProductionFunds(s, cost)) {
          w.blocked = "離席中の資金温存";
          continue;
        }
      }
      if (preferred === "harvest" && space(s, i)) {
        w.blocked = space(s, i);
        continue;
      }
      const route = routeTo(w.tile, adjacent(p.tile, s.lots), s.blocked, s);
      if (!route) {
        w.blocked = "到達不能";
        continue;
      }
      w.target = i;
      w.route = route;
      w.blocked = "";
      w.cursor = (i + 1) % s.plots.length;
      return;
    }
  }
}

export function work(
  s: State,
  free: boolean,
  perform: (
    job: Tool | Exclude<Job, Tool | "farmer">,
    i: number,
    farmer: boolean,
  ) => string,
  offline = false,
) {
  // When every plot is already assigned, idle farm workers cannot reserve
  // any task. Recheck after a reservation can have changed in this pass.
  let allPlotsTaken: boolean | undefined;
  for (const w of s.workers) {
    // Finish the current step even if manual input cancelled the job.
    if (w.progress) {
      if (s.blocked.includes(w.next)) {
        w.progress = 0;
        release(w);
        allPlotsTaken = undefined;
        continue;
      }
      if (++w.progress >= duration(w.next, s)) {
        w.tile = w.next;
        w.progress = 0;
      }
      continue;
    }
    if (w.target === null) {
      if (!facilityJob(w.job) && s.workers.length > s.plots.length) {
        allPlotsTaken ??= s.plots.every((_, index) =>
          s.workers.some((other) => other.target === index),
        );
        if (allPlotsTaken) {
          w.blocked = "";
          continue;
        }
      }
      reserve(s, w, free, offline);
      if (w.target !== null) allPlotsTaken = undefined;
    }
    if (w.target === null) continue;
    if (pausesPurchase(s, w, w.target) && !(free && !facilityJob(w.job))) {
      release(w);
      allPlotsTaken = undefined;
      w.blocked = purchasePaused;
      continue;
    }
    const task = facilityJob(w.job)
      ? s.sites[w.target - s.plots.length]?.kind === w.job
        ? w.job
        : undefined
      : plotTask(s, w.job, w.target);
    if (!task || w.route.some((n) => s.blocked.includes(n))) {
      release(w);
      allPlotsTaken = undefined;
      continue;
    }
    if (w.route.length) {
      w.next = w.route.shift()!;
      w.progress = 1;
      continue;
    }
    const faster = w.job === "farmer" && hasSkill(s, "farmTools");
    if (++w.work >= housing.workTicks - (faster ? 3 : 0)) {
      const error = perform(task, w.target, w.job === "farmer");
      release(w);
      allPlotsTaken = undefined;
      if (error) w.blocked = error;
    }
  }
}
