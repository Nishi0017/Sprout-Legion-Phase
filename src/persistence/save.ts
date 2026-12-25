import { enemies, type EnemyKind } from "../content/enemies";
import { skillIds } from "../content/skills";
import { plotTask } from "../core/workers";
import { frontier, maxAllyHP, previousAllyHP } from "../core/frontier";
import { lifetimeBonus, lifetimeTicks } from "../core/allies";
import { goldValue, previousGoldTotal } from "../core/gold";
import { farmJobs } from "../content/rules";
import {
  defaultRecovery,
  recoveryMaximum,
  recoveryModes,
} from "../core/recovery";
import {
  discover,
  expenseKinds,
  incomeKinds,
  recentSeconds,
  secondAt,
  statistics,
} from "../core/statistics";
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
  maxWave,
  legacyEnemyHP,
  stepMs,
  waveDelay,
  lastStoryWave,
  maxFieldMaterials,
  gate,
} from "../content/rules";
import { layout } from "../core/estate";
import { battleDefinition, sortieModes, type State } from "../core/game";
const int = z.int().nonnegative();
const crop = z.enum(Object.keys(crops) as (keyof typeof crops)[]);
const species = z.enum(Object.keys(fighters) as Species[]);
const counts = z.record(crop, int);
const enemy = z.enum(Object.keys(enemies) as EnemyKind[]);
const fieldPosition = {
  x: z.number().min(0).max(24),
  y: z.number().min(0).max(24),
};
const unit = z.object({
  id: int.positive(),
  crop: species,
  home: int.optional(),
  expires: int.optional(),
  enemy: enemy.optional(),
  ranch: int.optional(),
  hp: int.positive(),
  x: z.number().min(0).max(24),
  y: z.number().min(0).max(24),
  cool: int,
  hit: int,
});
const moving = { tile: int, next: int, progress: int };
const total = z.string().transform((raw, ctx) => {
  const value = previousGoldTotal(raw);
  if (value !== undefined) return value;
  ctx.addIssue({ code: "custom", message: "資金の集計値が無効です" });
  return z.NEVER;
});
const statsSchema = z.object({
  startedAt: int.nullable(),
  income: z.record(z.enum(incomeKinds), total),
  expense: z.record(z.enum(expenseKinds), total),
  discovered: z.array(species).max(species.options.length),
  unreadDiscoveries: z.array(species).max(species.options.length).default([]),
  automationReached: z.boolean().optional(),
  produced: z.partialRecord(species, int),
  kills: z.partialRecord(species, int),
  enemyKills: z.partialRecord(enemy, int).default({}),
  recent: z
    .array(
      z.object({
        second: int,
        income: total,
        expense: total,
        produced: int,
        kills: int,
      }),
    )
    .max(recentSeconds),
});
const state = z.object({
  stats: statsSchema.optional(),
  tutorial: z.enum(modes).default("skip"),
  money: z
    .string()
    .regex(/^\d+$/)
    .transform((raw) => goldValue(raw).toString()),
  lots: int.min(1).max(economy.maxLots),
  power: int.max(3),
  frontierLevel: int.max(frontier.maxLevel).default(0),
  skills: z.array(z.enum(skillIds)).default([]),
  army: int.max(3).optional(),
  longevity: int.max(economy.maxLevel).optional(),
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
        soul: species.nullable(),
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
          seeking: z.boolean().optional(),
          nursery: z.boolean().optional(),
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
      job: z.enum([...Object.keys(jobs), ...specialists, "farmer"] as Job[]),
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
  queue: z.array(unit).max(20).default([]),
  enemies: z.array(unit),
  nextId: int.positive(),
  wave: int.min(1).max(maxWave),
  best: int.max(maxWave),
  gateHP: int.max(gate.hp),
  result: z.enum(["idle", "fight", "won", "lost"]),
  legacyBattle: z.literal(true).optional(),
  repeat: z.boolean().optional(),
  sortieMode: z.enum(sortieModes).optional(),
  sortieStopped: z.boolean().default(false),
  discardedMaterials: int.default(0),
  clock: int,
  notice: z.string(),
  noticeUntil: int,
  restart: int,
  preparing: z.boolean().default(false),
  awayWave: z.int().min(-1).default(-1),
  recovery: z
    .object({
      mode: z.enum(recoveryModes),
      minimum: int.positive(),
    })
    .default(defaultRecovery),
  lastCleared: int.default(0),
});
export const saveVersion = 7;
export type Save = {
  version: typeof saveVersion;
  savedAt: number;
  state: State;
};
export const key = "sprout-legion.save",
  backup = key + ".previous";
export function encode(s: State, savedAt: number) {
  return JSON.stringify({ version: saveVersion, savedAt, state: s });
}
export function decode(raw: string): Save {
  const data = z
    .object({
      version: z.union([
        z.literal(0),
        z.literal(1),
        z.literal(2),
        z.literal(3),
        z.literal(4),
        z.literal(5),
        z.literal(6),
        z.literal(saveVersion),
      ]),
      savedAt: int,
      state,
    })
    .parse(JSON.parse(raw));
  const { loot, stats, army, queue, longevity, repeat, sortieMode, ...saved } =
    data.state;
  const hasFullStaff =
    saved.workers.some((w) => w.job === "farmer") ||
    farmJobs.every((job) => saved.workers.some((worker) => worker.job === job));
  const s: State = {
    ...saved,
    sortieMode: sortieMode ?? (repeat ? "repeat" : "advance"),
    longevity: longevity ?? army ?? 0,
    units: [...saved.units, ...queue],
    stats: {
      ...(stats ?? statistics(saved.clock)),
      automationReached: stats?.automationReached ?? hasFullStaff,
    },
  };
  if (data.version < 6 && s.result === "fight" && s.wave > lastStoryWave)
    s.legacyBattle = true;
  const allies = [
    ...s.sites.flatMap((b) => (b.batch?.parent ? [b.batch.parent] : [])),
    ...s.units,
    ...s.held,
  ];
  const ids = [...allies, ...s.workers, ...s.enemies].map((u) => u.id);
  const tiles = s.sites.map((b) => b.tile);
  const plots = s.plots.map((p) => p.tile);
  const targets = s.workers.flatMap((w) =>
    w.target === null ? [] : [w.target],
  );
  const unique = (values: number[]) => new Set(values).size === values.length;
  if (
    (s.stats.startedAt !== null && s.stats.startedAt > s.clock) ||
    new Set(s.stats.discovered).size !== s.stats.discovered.length ||
    new Set(s.stats.unreadDiscoveries).size !==
      s.stats.unreadDiscoveries.length ||
    s.stats.unreadDiscoveries.some(
      (kind) => !s.stats.discovered.includes(kind),
    ) ||
    s.stats.recent.some(
      (item, i, items) =>
        item.second < secondAt(s.stats.startedAt ?? 0) ||
        item.second > secondAt(s.clock) ||
        (i > 0 && item.second <= items[i - 1].second),
    ) ||
    (!s.advanced && s.lab.scientist) ||
    (!s.lab.scientist && (s.lab.era || s.lab.points || s.lab.progress)) ||
    (s.lab.era < 2 && (s.lab.auto || s.lab.parts)) ||
    (s.lab.era < 3 && s.lab.fluid) ||
    (s.lab.product
      ? s.lab.era < recipes[s.lab.product].era ||
        s.lab.left > recipes[s.lab.product].ticks
      : s.lab.left > 0) ||
    (!s.advanced && s.studies.length > 0) ||
    new Set(s.skills).size !== s.skills.length ||
    s.sites.some((b) => {
      if (!special(b.kind)) return !!b.batch;
      const p = b.batch;
      if (!s.studies.includes(b.kind) || !p || (p.remaining && p.ready.length))
        return true;
      if (b.kind === "ranch")
        return (
          !!p.fry ||
          (!!p.nursery && (!p.remaining || !!p.parent)) ||
          (!!p.parent && p.parent.crop !== "mash") ||
          p.ready.length > b.level ||
          p.ready.some((k) => k !== "boar")
        );
      if (p.parent || p.nursery || p.seeking) return true;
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
    s.best + 1 < s.wave ||
    (s.frontierLevel > 0 && s.lab.era < 3) ||
    s.awayWave > s.best ||
    s.recovery.minimum > recoveryMaximum ||
    allies.some(({ crop, expires }) => {
      // Existing saves used a uniform 90-second base for all species.
      const legacyTicks = ((90 + lifetimeBonus(s)) * 1000) / stepMs;
      const maximum = Math.max(legacyTicks, lifetimeTicks(s, crop));
      return (
        expires !== undefined &&
        (expires <= s.clock || expires > s.clock + maximum)
      );
    }) ||
    (s.recovery.mode === "fallback" && !s.best) ||
    s.lastCleared > s.best ||
    (s.result === "fight") !== !!s.enemies.length ||
    (s.legacyBattle && (s.result !== "fight" || s.wave <= lastStoryWave)) ||
    s.enemies.length > battleDefinition(s).count ||
    groundMaterials(s) + loot >
      (data.version < 6 ? economy.buffer : maxFieldMaterials) ||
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
        : w.target !== null && !plotTask(s, w.job, w.target),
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
  for (const ally of allies) {
    ally.expires ??= s.clock + lifetimeTicks(s, ally.crop);
    if (data.version < 6 && s.frontierLevel > 0) {
      const wounds = Math.max(0, previousAllyHP(s, ally.crop) - ally.hp);
      ally.hp = maxAllyHP(s, ally.crop) - wounds;
    } else if (data.version < 4)
      ally.hp = Math.min(ally.hp, maxAllyHP(s, ally.crop));
  }
  if (data.version < 4 && s.wave > lastStoryWave) {
    const previousHP = legacyEnemyHP(s.wave);
    const currentHP = battleDefinition(s).hp;
    for (const enemy of s.enemies)
      enemy.hp = Math.max(
        1,
        Math.round(currentHP * Math.min(1, enemy.hp / previousHP)),
      );
  }
  if (data.version < 5) {
    const previousKills = Object.values(s.stats.kills).reduce(
      (total, count) => total + count,
      0,
    );
    if (previousKills && !Object.keys(s.stats.enemyKills).length)
      s.stats.enemyKills.sprig = previousKills;
    if (
      s.lab.era === 3 &&
      s.best >= lastStoryWave &&
      !s.skills.includes("frontier")
    )
      s.skills.push("frontier");
    for (const w of s.workers) {
      if (special(w.job) || w.job === "farmer") continue;
      w.job = "farmer";
      w.target = null;
      w.route = [];
      w.work = 0;
      w.blocked = "";
    }
    if (s.workers.some((w) => w.job === "farmer"))
      s.stats.automationReached = true;
    s.units.push(...s.held);
    s.held = [];
    for (const plot of s.plots) plot.targets = { slime: 0, mash: 0, thorn: 0 };
  }
  // Souls in imported field drops have not yet been credited.
  s.drops = s.drops.filter((item) => {
    if (!item.soul) return true;
    s.souls[item.soul]++;
    return false;
  });
  if (!s.collector) {
    s.stock += s.cart.load;
    s.cart.load = 0;
  }
  if (
    sortieMode === undefined &&
    !s.preparing &&
    s.result === "won" &&
    !s.restart &&
    (s.wave !== lastStoryWave || repeat) &&
    (repeat || s.wave < maxWave)
  )
    s.restart = waveDelay;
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
  if (!stats) {
    for (const ally of allies) discover(s, ally.crop);
    for (const { batch } of s.sites) {
      if (!batch) continue;
      if (batch.parent) discover(s, batch.parent.crop);
      for (const ready of batch.ready) discover(s, ready);
    }
    for (const kind of species.options) if (s.souls[kind]) discover(s, kind);
    for (const { soul } of s.drops) if (soul) discover(s, soul);
    if (s.lab.product && !s.lab.left) discover(s, s.lab.product);
  }
  return { version: saveVersion, savedAt: data.savedAt, state: s };
}
