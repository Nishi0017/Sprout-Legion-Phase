import { z } from "zod";
import {
  buildings,
  crops,
  jobs,
  economy,
  farm,
  waves,
  gate,
} from "../content/rules";
import { active, layout } from "../core/estate";
import type { State } from "../core/game";
const int = z.int().nonnegative();
const crop = z.enum(Object.keys(crops) as (keyof typeof crops)[]);
const counts = z.record(crop, int);
const unit = z.object({
  id: int.positive(),
  crop,
  home: int.optional(),
  hp: int.positive(),
  x: z.number().min(0).max(24),
  y: z.number().min(0).max(24),
  cool: int,
  hit: int,
});
const moving = { tile: int, next: int, progress: int };
const state = z.object({
  money: z
    .string()
    .regex(/^\d+$/)
    .refine((v) => Number.isSafeInteger(Number(v))),
  lots: int.min(1).max(economy.maxLots),
  power: int.max(3),
  army: int.max(3),
  revision: int,
  stock: int,
  loot: int.max(economy.buffer),
  souls: counts,
  cart: z.object({ ...moving, load: int.max(economy.cartLoad) }),
  sites: z.array(
    z.object({
      tile: int,
      kind: z.enum(Object.keys(buildings) as (keyof typeof buildings)[]),
      level: int.min(1).max(3),
    }),
  ),
  plots: z.array(
    z.object({
      tile: int,
      crop,
      plan: crop,
      stage: z.enum(["empty", "seed", "wet", "ready"]),
      left: int,
      growth: int,
      emergency: z.boolean(),
      targets: counts,
    }),
  ),
  workers: z.array(
    z.object({
      ...moving,
      id: int.positive(),
      job: z.enum(Object.keys(jobs) as (keyof typeof jobs)[]),
      route: z.array(int),
      target: int.nullable(),
      work: int,
      cursor: int,
      blocked: z.string(),
    }),
  ),
  blocked: z.array(int),
  unlocked: z.array(crop),
  units: z.array(unit),
  held: z.array(unit),
  queue: z.array(unit).max(farm.queue),
  enemies: z.array(unit),
  nextId: int.positive(),
  wave: int.min(1).max(waves.length),
  best: int.max(waves.length),
  gateHP: int.max(gate.hp),
  result: z.enum(["idle", "fight", "won", "lost"]),
  repeat: z.boolean(),
  clock: int,
  notice: z.string(),
  noticeUntil: int,
  restart: int,
  awayWave: z.int().min(-1).default(-1),
  lastCleared: int.default(0),
});
export type Save = { version: 1; savedAt: number; state: State };
export const key = "sprout-legion.save",
  backup = key + ".previous";
export function encode(s: State, savedAt: number) {
  return JSON.stringify({ version: 1, savedAt, state: s });
}
export function decode(raw: string): Save {
  const data = z
    .object({
      version: z.union([z.literal(0), z.literal(1)]),
      savedAt: int,
      state,
    })
    .parse(JSON.parse(raw));
  const s = data.state;
  const ids = [
    ...s.workers,
    ...s.units,
    ...s.queue,
    ...s.held,
    ...s.enemies,
  ].map((u) => u.id);
  const tiles = s.sites.map((b) => b.tile);
  const plots = s.plots.map((p) => p.tile);
  const targets = s.workers.flatMap((w) =>
    w.target === null ? [] : [w.target],
  );
  const unique = (values: number[]) => new Set(values).size === values.length;
  if (
    !unique(ids) ||
    ids.some((id) => id >= s.nextId) ||
    !unique(tiles) ||
    !unique(plots) ||
    !unique(targets) ||
    tiles.some((n) => n >= 64 * s.lots || n === economy.exit) ||
    layout(structuredClone(s)) ||
    !s.unlocked.includes("slime") ||
    s.units.length > active(s) ||
    s.best + 1 < s.wave ||
    s.awayWave > s.best ||
    s.lastCleared > s.best ||
    (s.result === "fight") !== !!s.enemies.length ||
    s.enemies.length > waves[s.wave - 1].count ||
    s.loot + s.enemies.length > economy.buffer ||
    s.sites.filter((b) => b.kind === "bed").length !== plots.length ||
    s.plots.some(
      (p) =>
        !s.sites.some((b) => b.tile === p.tile && b.kind === "bed") ||
        !s.unlocked.includes(p.plan) ||
        !s.unlocked.includes(p.crop) ||
        (p.stage === "wet" && (!p.left || p.left > p.growth)),
    ) ||
    s.held.some((u) => u.home === undefined || !plots.includes(u.home)) ||
    s.workers.some(
      (w) =>
        w.target !== null &&
        (!s.plots[w.target] || s.plots[w.target].stage !== jobs[w.job].stage),
    )
  )
    throw Error("不整合なセーブ");
  s.blocked = s.sites.filter((b) => b.kind !== "road").map((b) => b.tile);
  if (
    s.workers.some((w) =>
      w.route.some((n) => n >= s.lots * 64 || s.blocked.includes(n)),
    )
  )
    throw Error("無効な経路");
  return { ...data, version: 1 };
}
