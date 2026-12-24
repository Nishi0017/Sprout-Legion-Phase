import { purchasesPaused } from "./recovery";
import { methods, special } from "../content/rules";
import { shortage } from "./village";
import { housing, jobs, roads, plots, farm, crops } from "../content/rules";
import { space } from "./estate";
import type { State, Job } from "./game";
import { goldAmount, goldValue } from "./gold";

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
export function hireCost(s: State, job: Job) {
  const count = BigInt(s.workers.filter((w) => w.job === job).length);
  const base = BigInt(special(job) ? methods[job].wage : jobs[job].cost);
  const numerator = base * housing.rate.numerator ** count;
  const denominator = housing.rate.denominator ** count;
  return goldAmount((numerator + denominator - 1n) / denominator);
}
export function duration(tile: number, s?: State) {
  if (s) {
    const road = s.sites.find((b) => b.kind === "road" && b.tile === tile);
    return road ? 4 - road.level : housing.grassTicks;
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
export function routeTo(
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
function pausesPurchase(s: State, w: Worker, index: number) {
  if (!purchasesPaused(s)) return false;
  if (w.job === "plant") return true;
  const batch =
    w.job === "pond" ? s.sites[index - s.plots.length]?.batch : undefined;
  return !!batch && !batch.fry && !batch.remaining && !batch.ready.length;
}

const purchasePaused = "出撃待ちの自動購入停止";

function reserve(s: State, w: Worker, free: boolean) {
  w.blocked = "";
  if (special(w.job)) {
    for (let j = 0; j < s.sites.length; j++) {
      const i = (w.cursor + j) % s.sites.length,
        b = s.sites[i],
        target = i + s.plots.length;
      if (
        b.kind !== w.job ||
        !b.batch ||
        b.batch.paused ||
        b.batch.remaining ||
        s.workers.some((other) => other.target === target)
      )
        continue;
      if (pausesPurchase(s, w, target)) {
        w.blocked = purchasePaused;
        continue;
      }
      const error = shortage(s, b);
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
  if (w.job === "plant" && purchasesPaused(s)) {
    w.blocked = purchasePaused;
    return;
  }
  for (let j = 0; j < s.plots.length; j++) {
    const i = (w.cursor + j) % s.plots.length,
      p = s.plots[i];
    if (
      p.stage !== jobs[w.job].stage ||
      s.workers.some((other) => other.target === i)
    )
      continue;
    if (
      w.job === "plant" &&
      !free &&
      goldValue(s.money) < crops[p.plan].price
    ) {
      w.blocked = "種代不足";
      continue;
    }
    if (w.job === "harvest" && space(s, i)) {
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
export function work(
  s: State,
  free: boolean,
  perform: (job: Job, i: number) => string,
) {
  for (const w of s.workers) {
    // Finish the current step even if manual input cancelled the job.
    if (w.progress) {
      if (s.blocked.includes(w.next)) {
        w.progress = 0;
        release(w);
        continue;
      }
      if (++w.progress >= duration(w.next, s)) {
        w.tile = w.next;
        w.progress = 0;
      }
      continue;
    }
    if (w.target === null) reserve(s, w, free);
    if (w.target === null) continue;
    if (pausesPurchase(s, w, w.target)) {
      release(w);
      w.blocked = purchasePaused;
      continue;
    }
    if (
      (special(w.job)
        ? s.sites[w.target - s.plots.length]?.kind !== w.job
        : s.plots[w.target].stage !== jobs[w.job].stage) ||
      w.route.some((n) => s.blocked.includes(n))
    ) {
      release(w);
      continue;
    }
    if (w.route.length) {
      w.next = w.route.shift()!;
      w.progress = 1;
      continue;
    }
    if (++w.work >= housing.workTicks) {
      const error = perform(w.job, w.target);
      release(w);
      if (error) w.blocked = error;
    }
  }
}
