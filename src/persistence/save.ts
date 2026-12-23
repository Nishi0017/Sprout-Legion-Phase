import { groundMaterials } from "../core/drops";
import { modes } from "../core/tutorial";
import { lab } from "../core/life";
import { labRules, products, recipes } from "../content/life";
import {
  special,
  specialists,
  creatures,
  fighters,
  villageRules,
  type Species,
} from "../content/rules";
import type { Job } from "../core/game";
import { z } from "zod";
import {
  buildings,
  crops,
  jobs,
  economy,
  farm,
  waves,
  waveDelay,
  gate,
} from "../content/rules";
import { active, layout } from "../core/estate";
import { nextBattle, type State } from "../core/game";
const int = z.int().nonnegative();
const crop = z.enum(Object.keys(crops) as (keyof typeof crops)[]);
const counts = z.record(crop, int);
const fieldPosition = {
  x: z.number().min(0).max(24),
  y: z.number().min(0).max(24),
};
const unit = z.object({
  id: int.positive(),
  crop: z.enum(Object.keys(fighters) as Species[]),
  home: int.optional(),
  hp: int.positive(),
  x: z.number().min(0).max(24),
  y: z.number().min(0).max(24),
  cool: int,
  hit: int,
});
const moving = { tile: int, next: int, progress: int };
const state = z.object({
  tutorial: z.enum(modes).default("skip"),
  money: z
    .string()
    .regex(/^\d+$/)
    .refine((v) => Number.isSafeInteger(Number(v))),
  lots: int.min(1).max(economy.maxLots),
  power: int.max(3),
  army: int.max(3),
  revision: int,
  stock: int,
  collector: z.boolean().default(false),
  haul: int.max(economy.maxLevel).default(0),
  loot: int.max(economy.buffer).default(0),
  fallen: int.default(0),
  drops: z
    .array(
      z.object({
        ...fieldPosition,
        id: int.positive(),
        soul: z.enum(Object.keys(fighters) as Species[]).nullable(),
        expires: int,
      }),
    )
    .default([]),
  lab: z
    .object({
      era: int.max(3),
      scientist: z.boolean(),
      points: int.max(labRules.cap),
      progress: int.max(labRules.period - 1),
      auto: z.boolean(),
      parts: int.max(labRules.cap),
      fluid: int.max(labRules.cap),
      product: z.enum(products).nullable(),
      left: int,
    })
    .default(lab),
  souls: z.object({
    fairy: int.default(0),
    forge: int.default(0),
    mist: int.default(0),
    queen: int.default(0),
    slime: int,
    mash: int,
    thorn: int,
    boar: int.default(0),
    turtle: int.default(0),
    fin: int.default(0),
    koi: int.default(0),
  }),
  advanced: z.boolean().default(false),
  studies: z.array(z.enum(specialists)).default([]),
  seed: int.max(4294967295).default(villageRules.seed),
  feed: int.max(villageRules.limit).default(0),
  gear: int.max(villageRules.limit).default(0),
  cart: z.object({
    ...moving,
    load: int.max(economy.cartLoad),
    field: z.object(fieldPosition).nullable().default(null),
  }),
  sites: z.array(
    z.object({
      tile: int,
      batch: z
        .object({
          parent: unit.optional(),
          remaining: int.max(180),
          ready: z
            .array(z.enum(Object.keys(creatures) as (keyof typeof creatures)[]))
            .max(4),
          fry: int.max(4),
          paused: z.boolean(),
        })
        .optional(),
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
      job: z.enum([...Object.keys(jobs), ...specialists] as Job[]),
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
  preparing: z.boolean().default(false),
  awayWave: z.int().min(-1).default(-1),
  lastCleared: int.default(0),
});
export type Save = { version: 3; savedAt: number; state: State };
export const key = "sprout-legion.save",
  backup = key + ".previous";
export function encode(s: State, savedAt: number) {
  return JSON.stringify({ version: 3, savedAt, state: s });
}
export function decode(raw: string): Save {
  const data = z
    .object({
      version: z.union([
        z.literal(0),
        z.literal(1),
        z.literal(2),
        z.literal(3),
      ]),
      savedAt: int,
      state,
    })
    .parse(JSON.parse(raw));
  const { loot, ...s } = data.state;
  const ids = [
    ...s.sites.flatMap((b) => (b.batch?.parent ? [b.batch.parent] : [])),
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
    (!s.advanced && s.lab.scientist) ||
    (!s.lab.scientist && (s.lab.era || s.lab.points || s.lab.progress)) ||
    (s.lab.era < 2 && (s.lab.auto || s.lab.parts)) ||
    (s.lab.era < 3 && s.lab.fluid) ||
    (s.lab.product
      ? s.lab.era < recipes[s.lab.product].era ||
        s.lab.left > recipes[s.lab.product].ticks
      : s.lab.left > 0) ||
    (!s.advanced && s.studies.length > 0) ||
    (s.advanced &&
      (s.best < villageRules.wave || !s.unlocked.includes("mash"))) ||
    s.sites.some((b) => {
      if (!special(b.kind)) return !!b.batch;
      const p = b.batch;
      if (!s.studies.includes(b.kind) || !p || (p.remaining && p.ready.length))
        return true;
      if (b.kind === "ranch")
        return (
          !!p.fry ||
          (!!p.parent && p.parent.crop !== "mash") ||
          (!p.parent && !!(p.remaining || p.ready.length)) ||
          p.ready.length > b.level ||
          p.ready.some((k) => k !== "boar")
        );
      if (p.parent) return true;
      if (b.kind === "pond")
        return (
          p.fry > b.level + 1 ||
          (!!p.remaining && !p.fry) ||
          p.ready.length > b.level + 1 ||
          p.ready.some((k) => k !== "turtle")
        );
      return (
        !!p.fry ||
        p.ready.length > 1 ||
        p.ready.some((k) => k !== "fin" && k !== "koi")
      );
    }) ||
    !unique([...ids, ...s.drops.map((item) => item.id)]) ||
    s.drops.some(
      (item) =>
        item.id >= s.nextId ||
        item.expires <= s.clock ||
        item.expires > s.clock + economy.dropTicks,
    ) ||
    (s.cart.field !== null &&
      (s.cart.tile !== economy.exit || s.cart.progress !== 0)) ||
    ids.some((id) => id >= s.nextId) ||
    !unique(tiles) ||
    !unique(plots) ||
    !unique(targets) ||
    tiles.some((n) => n >= 64 * s.lots || n === economy.exit) ||
    layout(structuredClone(s), true) ||
    !s.unlocked.includes("slime") ||
    s.units.length > active(s) ||
    s.best + 1 < s.wave ||
    s.awayWave > s.best ||
    s.lastCleared > s.best ||
    (s.result === "fight") !== !!s.enemies.length ||
    s.enemies.length > waves[s.wave - 1].count ||
    groundMaterials(s) + loot + s.enemies.length > economy.buffer ||
    s.sites.filter((b) => b.kind === "bed").length !== plots.length ||
    s.plots.some(
      (p) =>
        !s.sites.some((b) => b.tile === p.tile && b.kind === "bed") ||
        !s.unlocked.includes(p.plan) ||
        !s.unlocked.includes(p.crop) ||
        (p.stage === "wet" && (!p.left || p.left > p.growth)),
    ) ||
    s.held.some((u) => u.home === undefined || !plots.includes(u.home)) ||
    s.workers.some((w) =>
      special(w.job)
        ? !s.studies.includes(w.job) ||
          (w.target !== null &&
            s.sites[w.target - s.plots.length]?.kind !== w.job)
        : w.target !== null &&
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
  // Older saves could stop permanently on the victory screen.
  if (s.result === "won" && !s.restart && nextBattle(s)) s.restart = waveDelay;
  // Older saves stored uncollected materials as a single count.
  for (let i = 0; i < loot; i++) {
    s.drops.push({
      id: s.nextId++,
      x: gate.x + (i % 5) * 0.55,
      y: gate.y - Math.floor(i / 5) * 0.55,
      soul: null,
      expires: s.clock + economy.dropTicks,
    });
  }
  return { version: 3, savedAt: data.savedAt, state: s };
}
