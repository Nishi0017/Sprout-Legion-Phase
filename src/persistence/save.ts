import { mineRules } from "../content/mine";
import { createMine } from "../core/mine";
import {
  factories,
  factoryKinds,
  factoryRecipeIds,
  factoryRecipes,
  isFactory,
} from "../content/factories";
import { logistics, priorities } from "../core/allocation";
import { materials, receiveMaterial } from "../core/materials";
import { passiveIds, passiveRules, tapRules } from "../content/renown";
import { proofBalance, renown } from "../core/renown";
import { bossWave } from "../content/rules";
import { potionIds } from "../content/potions";
import { shop } from "../core/potions";
import { enemies, enemyArea, type EnemyKind } from "../content/enemies";
import { skillIds } from "../content/skills";
import { facilityJob, plotTask } from "../core/workers";
import { frontier, maxAllyHP, previousAllyHP } from "../core/frontier";
import { refundableResources, refundScale } from "../core/productionCost";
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
  funds,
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
const productionCost = z.partialRecord(
  z.enum([...refundableResources, "slimeSoul"]),
  int.max(12000),
);
const unit = z.object({
  cost: productionCost.optional(),
  deployed: z.literal(true).optional(),
  waitHalf: z.literal(true).optional(),
  id: int.positive(),
  crop: species,
  home: int.optional(),
  expires: int.optional(),
  enemy: enemy.optional(),
  windup: z
    .object({ ...fieldPosition, until: int, gate: z.boolean() })
    .optional(),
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
  income: z.object({
    bounty: total,
    bonus: total,
    sale: total,
    refund: total.default("0"),
    mining: total.default("0"),
    mission: total.default("0"),
  }),
  expense: z.record(z.enum(expenseKinds), total),
  discovered: z.array(species).max(species.options.length),
  unreadDiscoveries: z.array(species).max(species.options.length).default([]),
  automationReached: z.boolean().optional(),
  produced: z.partialRecord(species, int),
  kills: z.partialRecord(species, int),
  tapKills: int.default(0),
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
const cart = z.object({
  ...moving,
  load: int.max(economy.cartLoad),
  target: int.positive().optional(),
  field: z.object(fieldPosition).nullable().default(null),
});
const state = z.object({
  stats: statsSchema.optional(),
  logistics: z
    .object({
      minimum: z.partialRecord(z.enum(materials), int),
      auto: z.partialRecord(
        z.enum(["feed", "gear", "parts", "fluid"]),
        z.boolean(),
      ),
      queue: z.record(
        z.string().regex(/^(lab|site:[0-9]{1,3})$/),
        z.object({
          since: int,
          partial: int.optional(),
          progress: int.optional(),
          retry: int.optional(),
        }),
      ),
    })
    .default(logistics),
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
      researchRemainder: int.max(4).default(0),
      productCost: productionCost.optional(),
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
  cart,
  extraCarts: z.array(cart).max(192).default([]),
  sites: z.array(
    z.object({
      tile: int,
      factory: z
        .object({
          recipe: z.enum(factoryRecipeIds),
          paused: z.boolean(),
          priority: z.enum(priorities),
          requestUntil: int.optional(),
          cycle: z
            .object({
              left: int,
              duration: int.positive(),
              cost: productionCost,
            })
            .optional(),
        })
        .optional(),
      mine: z
        .object({
          earned: total,
          cycle: z
            .object({
              left: int.positive(),
              duration: int.positive(),
              gold: int.positive(),
              worker: int.positive().optional(),
            })
            .optional(),
        })
        .optional(),
      batch: z
        .object({
          parent: unit.optional(),
          inputCost: productionCost.optional(),
          readyCost: productionCost.optional(),
          batchSize: int.min(1).max(4).optional(),
          seeking: z.boolean().optional(),
          nursery: z.boolean().optional(),
          remaining: int.max(180),
          ready: z
            .array(z.enum(Object.keys(creatures) as (keyof typeof creatures)[]))
            .max(4),
          fry: int.max(4),
          paused: z.boolean(),
          priority: z.enum(priorities).optional(),
          requestUntil: int.optional(),
          sendAll: z.boolean().optional(),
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
      seedCost: int
        .max(Math.max(...Object.values(crops).map((crop) => crop.price)))
        .optional(),
      targets: counts,
    }),
  ),
  workers: z.array(
    z.object({
      ...moving,
      id: int.positive(),
      job: z.enum([
        ...Object.keys(jobs),
        ...specialists,
        ...factoryKinds,
        "farmer",
        "miner",
      ] as (Job | "miner")[]),
      hireCost: z.union([int, z.string().regex(/^\d+$/)]).optional(),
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
  lastDefeatedWave: int.max(maxWave).optional(),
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
  recoveryWait: z.object({ ticks: int, peak: int }).optional(),
  lastCleared: int.default(0),
  automaticBattle: z.literal(true).optional(),
  waveStreaks: z
    .array(z.object({ wave: int.min(1).max(maxWave), wins: int.min(1).max(3) }))
    .max(32)
    .default([]),
  refundRemainder: z
    .partialRecord(z.enum(refundableResources), int.max(refundScale - 1))
    .default({}),
  refundOverflow: int.default(0),
  shop: z
    .object({
      medals: int,
      owned: z.partialRecord(z.enum(potionIds), int),
      purchased: z.partialRecord(z.enum(potionIds), int),
      used: z.partialRecord(z.enum(potionIds), int),
      expires: z.partialRecord(z.enum(potionIds), int),
      productionCarry: int.max(99),
      researchCarry: int.max(99),
      bountyCarry: int.max(99),
    })
    .default(shop),
  battleBountyExtra: total.default("0"),
  renown: z
    .object({
      levels: z.partialRecord(
        z.enum(passiveIds),
        int.min(1).max(passiveRules.cap),
      ),
      unclearedBoss: int.max(maxWave),
      tapLevel: int.max(tapRules.maxLevel),
    })
    .default(renown),
  tappedBattle: z.literal(true).optional(),
  tapReadyAt: int.default(0),
  missionClaims: z.record(z.string(), z.literal(true)).default({}),
});
export const saveVersion = 15;
export type Save = {
  version: typeof saveVersion;
  savedAt: number;
  foregroundMs?: number;
  foregroundAt?: number;
  state: State;
};
export const key = "sprout-legion.save",
  backup = key + ".previous";
export function encode(
  s: State,
  savedAt: number,
  foregroundMs = 0,
  foregroundAt?: number,
) {
  return JSON.stringify({
    version: saveVersion,
    savedAt,
    ...(foregroundMs > 0 && { foregroundMs, foregroundAt }),
    state: s,
  });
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
        z.literal(7),
        z.literal(8),
        z.literal(9),
        z.literal(10),
        z.literal(11),
        z.literal(12),
        z.literal(13),
        z.literal(14),
        z.literal(saveVersion),
      ]),
      savedAt: int,
      foregroundMs: z
        .number()
        .nonnegative()
        .max(Number.MAX_SAFE_INTEGER)
        .optional(),
      foregroundAt: int.optional(),
      state,
    })
    .parse(JSON.parse(raw));
  const { loot, stats, army, queue, longevity, repeat, sortieMode, ...saved } =
    data.state;
  const hasFullStaff =
    saved.workers.some((w) => w.job === "farmer") ||
    farmJobs.every((job) => saved.workers.some((worker) => worker.job === job));
  const miners = saved.workers.filter((w) => w.job === "miner");
  if (miners.length && (data.version === saveVersion || !saved.best))
    throw Error("不整合な採掘係のセーブ");
  const workers = saved.workers.flatMap(
    ({ job, hireCost: _hireCost, ...worker }) =>
      job === "miner" ? [] : [{ ...worker, job }],
  );
  const s: State = {
    ...saved,
    workers,
    sites: saved.sites.map(({ mine: legacyMine, ...site }) => {
      if (!legacyMine) return site;
      const mine = createMine(site.level);
      mine.earned = legacyMine.earned;
      if (legacyMine.cycle) {
        const { left, duration, gold } = legacyMine.cycle;
        mine.cycle = { left, duration, gold };
      }
      return { ...site, mine };
    }),
    lastDefeatedWave:
      saved.lastDefeatedWave ?? (saved.result === "lost" ? saved.wave : 0),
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
  const ids = [...allies, ...saved.workers, ...s.enemies].map((u) => u.id);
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
    proofBalance(s) < 0 ||
    (s.renown.unclearedBoss !== 0 &&
      (s.renown.unclearedBoss !== s.best + 1 ||
        !bossWave(s.renown.unclearedBoss))) ||
    s.enemies.some(
      (e) =>
        e.windup &&
        (e.windup.until <= s.clock ||
          e.windup.until >
            s.clock + (enemyArea(e.enemy ?? "sprig", s.wave)?.windup ?? 0)),
    ) ||
    (!s.advanced && s.lab.scientist) ||
    (!s.lab.scientist && (s.lab.era || s.lab.points || s.lab.progress)) ||
    (s.lab.era < 2 && s.lab.parts) ||
    (s.lab.era < 3 && s.lab.fluid) ||
    (s.lab.product
      ? s.lab.era < recipes[s.lab.product].era ||
        s.lab.left > recipes[s.lab.product].ticks
      : s.lab.left > 0) ||
    (!s.advanced && s.studies.length > 0) ||
    new Set(s.skills).size !== s.skills.length ||
    s.sites.some((b) => {
      if (isFactory(b.kind) !== !!b.factory) return true;
      if (
        b.factory &&
        (!s.advanced ||
          factoryRecipes[b.factory.recipe].kind !== b.kind ||
          factoryRecipes[b.factory.recipe].era > s.lab.era ||
          (b.factory.cycle && b.factory.cycle.left > b.factory.cycle.duration))
      )
        return true;
      if ((b.kind === "mine") !== Boolean(b.mine)) return true;
      if (b.mine && (!s.best || b.mine.cycle.left > b.mine.cycle.duration))
        return true;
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
    (!s.collector && s.extraCarts.length > 0) ||
    !unique(
      [s.cart, ...s.extraCarts].flatMap((c) =>
        c.target === undefined ? [] : [c.target],
      ),
    ) ||
    [s.cart, ...s.extraCarts].some(
      (c) => c.field !== null && (c.tile !== economy.exit || c.progress !== 0),
    ) ||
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
    s.waveStreaks.some(({ wave }) => wave > s.best) ||
    !unique(s.waveStreaks.map(({ wave }) => wave)) ||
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
      isFactory(w.job)
        ? !s.advanced ||
          s.lab.era < factories[w.job].era ||
          (w.target !== null &&
            s.sites[w.target - s.plots.length]?.kind !== w.job)
        : special(w.job)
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
      if (facilityJob(w.job) || w.job === "farmer") continue;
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
    receiveMaterial(s, "stock", s.cart.load);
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
  if (miners.length) {
    const refund = miners.reduce(
      (sum, miner) => sum + goldValue(miner.hireCost ?? mineRules.legacyWage),
      0n,
    );
    if (refund) funds(s, "refund", refund);
  }
  return {
    version: saveVersion,
    savedAt: data.savedAt,
    ...(data.foregroundMs && { foregroundMs: data.foregroundMs }),
    ...(data.foregroundAt !== undefined && { foregroundAt: data.foregroundAt }),
    state: s,
  };
}
