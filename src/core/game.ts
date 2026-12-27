import { isFactory, type FactoryKind } from "../content/factories";
import {
  advanceFactories,
  factoryCommand,
  factoryWorkerUnlocked,
  startBasicFactories,
  startFactory,
  type FactoryAction,
} from "./factories";
import {
  autoSelling,
  invalidateAllocation,
  freeIngredient,
  sellMaterial,
  syncAllocation,
} from "./allocation";
import { materials } from "./materials";
import {
  passivePercent,
  renown,
  resetPassives,
  studyTap,
  tapDamage,
  trainPassive,
} from "./renown";
import { supportRules, tapRules, type Passive } from "../content/renown";
import { advanceMines } from "./mine";
import { boost, buyPotion, productionSteps, shop, usePotion } from "./potions";
import type { Potion } from "../content/potions";
import { claimMissions } from "./missions";
import {
  enemies,
  enemyKind,
  enemyHP,
  enemyDamage,
  enemyArea,
  combatValue,
  type EnemyKind,
} from "../content/enemies";
import type { SkillId } from "../content/skills";
import { unlockSkill } from "./skills";
import {
  allyAttack,
  flowerHealing,
  maxAllyHP,
  studyFrontier,
} from "./frontier";
import type { ProductionCost, RefundableResource } from "./productionCost";
import { expireAllies, newAlly } from "./allies";
import {
  defaultRecovery,
  sortieCount,
  recoveryWaitLimit,
  type RecoveryWait,
  recoveryMaximum,
  recoveryModes,
  recoveryWave,
  hasReinforcements,
  preservesProductionFunds,
  type RecoveryPolicy,
} from "./recovery";
import {
  funds,
  recordKill,
  recordProduction,
  statistics,
  type Statistics,
} from "./statistics";
import type { BattleListener } from "./battleEvents";
import { collect, drop, groundMaterials } from "./drops";
import type { Tutorial } from "./tutorial";
import { advanceLab, operate, type LabAction } from "./life";
import {
  growVillage,
  parentSeed,
  routeParent,
  needsParent,
  village,
  villageCommand,
  type VillageAction,
} from "./village";
import { fighters, special, type Species, type Method } from "../content/rules";
import {
  estate,
  bed,
  point,
  beds,
  residents,
  transitMaterials,
  holdLimit,
  entrance,
  manage,
  transport,
  wants,
  space,
  type Management,
} from "./estate";
import { economy, affinity, multiplier } from "../content/rules";
import { displayGold, goldAmount, goldValue, type Gold } from "./gold";
import {
  plots,
  farm,
  farmJobs,
  crops,
  jobs,
  type Crop,
  foe,
  waveDefinition,
  previousWaveDefinition,
  maxWave,
  waveDelay,
  waveLabel,
  bossWave,
  gate,
} from "../content/rules";
import { hireCost, release, work, type Worker } from "./workers";
export type Tool = keyof typeof jobs;
export type Job = Tool | Method | "farmer" | FactoryKind;
type Action =
  | FactoryAction
  | { type: "trainPassive"; id: Passive }
  | { type: "resetPassives" }
  | { type: "studyTap" }
  | { type: "tapEnemy"; id: number; now: number }
  | { type: "claimMissions"; id?: string; special?: boolean; series?: string }
  | { type: "buyPotion"; id: Potion }
  | { type: "usePotion"; id: Potion; now: number }
  | { type: "unlockSkill"; id: SkillId }
  | { type: "skipGuide" }
  | { type: "readDiscovery"; species: Species }
  | { type: "stopFollow" }
  | { type: "frontierStudy" }
  | LabAction
  | VillageAction
  | { type: "away"; wave: number }
  | ({ type: "recovery" } & RecoveryPolicy)
  | Management
  | { type: "hire"; job: Job }
  | { type: "fire"; id: number }
  | { type: "research"; crop: Crop }
  | { type: "planBeds"; crop: Crop; indices: number[] }
  | { type: "plan"; all?: boolean; crop: Crop; from: number; to: number }
  | { [K in Tool]: { type: K; index: number } }[Tool]
  | { type: "wave"; wave: number }
  | { type: "selectWave"; wave: number }
  | { type: "collectDrop"; id: number }
  | { type: "sortieMode"; mode: SortieMode }
  | { type: "stopSortie" };
export type Unit = {
  home?: number;
  cost?: ProductionCost;
  deployed?: true;
  waitHalf?: true;
  expires?: number;
  enemy?: EnemyKind;
  windup?: { x: number; y: number; until: number; gate: boolean };
  ranch?: number;
  crop: Species;
  id: number;
  x: number;
  y: number;
  hp: number;
  cool: number;
  hit: number;
};
export const sortieModes = ["single", "advance", "repeat"] as const;
export type SortieMode = (typeof sortieModes)[number];

export type State = ReturnType<typeof village> &
  ReturnType<typeof estate> & {
    tutorial: Tutorial;
    missionClaims: Record<string, true>;
    shop: ReturnType<typeof shop>;
    battleBountyExtra: string;
    renown: ReturnType<typeof renown>;
    tappedBattle?: true;
    tapReadyAt: number;
    refundRemainder: Partial<Record<RefundableResource, number>>;
    refundOverflow: number;
    automaticBattle?: true;
    waveStreaks: { wave: number; wins: number }[];
    awayWave: number;
    recovery: RecoveryPolicy;
    recoveryWait?: RecoveryWait;
    frontierLevel: number;
    skills: SkillId[];
    lastCleared: number;
    lastDefeatedWave: number;
    money: string;
    stats: Statistics;
    workers: Worker[];
    blocked: number[];
    unlocked: Crop[];
    plots: ReturnType<typeof bed>[];
    units: Unit[];
    enemies: Unit[];
    legacyBattle?: true;
    nextId: number;
    wave: number;
    best: number;
    gateHP: number;
    result: "idle" | "fight" | "won" | "lost";
    sortieMode: SortieMode;
    sortieStopped: boolean;
    discardedMaterials: number;
    clock: number;
    notice: string;
    noticeUntil: number;
    restart: number;
    preparing: boolean;
  };
export function initial(): State {
  return {
    ...estate(),
    ...village(),
    tutorial: "intro",
    missionClaims: {},
    shop: shop(),
    battleBountyExtra: "0",
    renown: renown(),
    tapReadyAt: 0,
    refundRemainder: {},
    refundOverflow: 0,
    waveStreaks: [],
    awayWave: -1,
    recovery: { ...defaultRecovery },
    frontierLevel: 0,
    skills: [],
    lastCleared: 0,
    lastDefeatedWave: 0,
    money: String(farm.gold),
    stats: statistics(),
    workers: [],
    blocked: [14, ...plots.map(([x, y]) => y * 8 + x)],
    unlocked: ["slime"],
    plots: plots.map(([x, y]) => bed(y * 8 + x)),
    units: [],
    enemies: [],
    nextId: 1,
    wave: 1,
    best: 0,
    gateHP: gate.hp,
    result: "idle",
    sortieMode: "advance",
    sortieStopped: false,
    discardedMaterials: 0,
    clock: 0,
    notice: "",
    noticeUntil: 0,
    restart: 0,
    preparing: false,
  };
}
export function rescue(s: State, suspended = false) {
  return (
    (s.result !== "fight" || suspended) &&
    goldValue(s.money) < farm.price &&
    !s.held.length &&
    !freeIngredient(s, "stock") &&
    !groundMaterials(s) &&
    !transitMaterials(s) &&
    !s.units.length &&
    s.plots.every((p) => p.stage === "empty")
  );
}
function unit(s: State, x: number, y: number, hp: number): Unit {
  return { crop: "slime", id: s.nextId++, x, y, hp, cool: 0, hit: 0 };
}
const stabilityWins = 3;
export const stableWave = (s: State) =>
  s.waveStreaks.reduce(
    (best, { wave, wins }) =>
      wins >= stabilityWins && wave <= s.best ? Math.max(best, wave) : best,
    0,
  );

function recordWaveResult(s: State, won: boolean) {
  const index = s.waveStreaks.findIndex((entry) => entry.wave === s.wave);
  if (!won) {
    if (index >= 0) s.waveStreaks.splice(index, 1);
  } else if (s.automaticBattle && !s.tappedBattle && s.wave <= s.best) {
    const previous = index >= 0 ? s.waveStreaks.splice(index, 1)[0].wins : 0;
    s.waveStreaks.push({
      wave: s.wave,
      wins: Math.min(stabilityWins, previous + 1),
    });
    if (s.waveStreaks.length > 32) s.waveStreaks.shift();
  }
  delete s.automaticBattle;
  delete s.tappedBattle;
}

export function battleDefinition(s: State) {
  return s.legacyBattle
    ? previousWaveDefinition(s.wave)
    : waveDefinition(s.wave);
}
export function nextBattle(s: State) {
  if (s.sortieStopped || s.sortieMode === "single") return null;
  if (s.sortieMode === "repeat") return s.wave;
  return s.wave < maxWave ? s.wave + 1 : null;
}
export function scheduledBattle(s: State) {
  if (s.sortieStopped || !s.restart) return null;
  if (s.result === "lost") return recoveryWave(s);
  if (s.result === "idle" || s.sortieMode === "single") return s.wave;
  return nextBattle(s);
}
export function begin(s: State, w: number, automatic = false) {
  s.battleBountyExtra = "0";
  delete s.tappedBattle;
  s.automaticBattle = automatic || undefined;
  for (const u of s.units)
    if (u.ranch === undefined && u.x >= gate.x) u.deployed = true;
  delete s.legacyBattle;
  s.wave = w;
  s.lastDefeatedWave = 0;
  s.gateHP = gate.hp;
  s.result = "fight";
  s.restart = 0;
  s.preparing = false;
  const def = waveDefinition(w);
  s.enemies = Array.from({ length: def.count }, (_, i) => {
    const enemy = enemyKind(w, i);
    return {
      ...unit(
        s,
        def.count <= 5
          ? foe.spawn + i * foe.spacing
          : foe.spawn + Math.floor(i / 8) * 1.25,
        def.count <= 5 ? gate.y : gate.y + ((i % 8) - 3.5) * 0.42,
        enemyHP(def, w, enemy),
      ),
      enemy,
    };
  });
}
export function command(
  s: State,
  a: Action,
  farmOnly = false,
  farmer = false,
  offline = false,
  show?: BattleListener,
): string {
  invalidateAllocation(s);
  if (
    a.type === "produceFactory" ||
    a.type === "pauseFactory" ||
    a.type === "factoryRecipe" ||
    a.type === "factoryPriority"
  )
    return factoryCommand(s, a);

  if (a.type === "tapEnemy")
    return offline
      ? "離席中はタップできません"
      : tapEnemy(s, a.id, a.now, show);
  if (a.type === "trainPassive") return trainPassive(s, a.id);
  if (a.type === "resetPassives") return resetPassives(s);
  if (a.type === "studyTap") return studyTap(s);
  if (a.type === "claimMissions")
    return claimMissions(s, a.id, a.special, a.series);
  if (a.type === "buyPotion") return buyPotion(s.shop, a.id);
  if (a.type === "usePotion") return usePotion(s.shop, a.id, a.now);
  if (a.type === "unlockSkill") return unlockSkill(s, a.id);
  if (a.type === "frontierStudy") return studyFrontier(s);
  if (a.type === "readDiscovery") {
    const index = s.stats.unreadDiscoveries.indexOf(a.species);
    if (index >= 0) s.stats.unreadDiscoveries.splice(index, 1);
    return "";
  }
  if (a.type === "collectDrop") return collect(s, a.id);
  if (a.type === "skipGuide") {
    s.tutorial = "skip";
    return "";
  }
  if (a.type === "stopFollow") {
    if (s.tutorial === "follow") s.tutorial = "manual";
    return "";
  }
  if (a.type === "lab") return operate(s, a.task);
  if (
    a.type === "advance" ||
    a.type === "study" ||
    a.type === "tend" ||
    a.type === "pauseSite" ||
    a.type === "productionPriority" ||
    a.type === "parentMode" ||
    a.type === "retire"
  ) {
    const error = villageCommand(s, a, offline);
    if (!error && "tile" in a) {
      const target =
        s.plots.length + s.sites.findIndex((b) => b.tile === a.tile);
      for (const w of s.workers) if (w.target === target) release(w);
    }
    return error;
  }
  if (a.type === "recovery") {
    if (!recoveryModes.includes(a.mode)) return "敗北時の設定が無効です";
    if (
      !Number.isInteger(a.minimum) ||
      a.minimum < 1 ||
      a.minimum > recoveryMaximum
    )
      return `再出撃の必要数は1〜${recoveryMaximum}体で選んでください`;
    if (a.mode === "fallback" && !s.best)
      return "最初のWave攻略後に設定できます";
    if (s.recovery.minimum !== a.minimum || s.recovery.mode !== a.mode)
      delete s.recoveryWait;
    s.recovery = { mode: a.mode, minimum: a.minimum };
    return "";
  }
  if (a.type === "away") {
    if (!Number.isInteger(a.wave) || a.wave < -1 || a.wave > s.best)
      return "攻略済みのWaveを選択してください";
    s.awayWave = a.wave;
    return "";
  }
  if (a.type === "hire") {
    if (isFactory(a.job) && !factoryWorkerUnlocked(s, a.job))
      return "施設が未解放です";
    if (
      special(a.job)
        ? !s.studies.includes(a.job)
        : a.job !== "farmer" && !isFactory(a.job) && !Object.hasOwn(jobs, a.job)
    )
      return "職種が無効です";
    if (!beds(s)) return "先に住宅を建設してください";
    if (residents(s) >= beds(s)) return "住宅が満員です";
    const price = hireCost(s, a.job);
    if (goldValue(s.money) < goldValue(price))
      return "雇用資金が不足しています";
    funds(s, "hire", price);
    if (
      s.best &&
      s.tutorial !== "skip" &&
      (a.job === "farmer" || a.job === "plant")
    )
      s.tutorial = "done";
    s.workers.push({
      job: a.job,
      id: s.nextId++,
      tile: entrance(s),
      next: entrance(s),
      route: [],
      progress: 0,
      work: 0,
      cursor: 0,
      target: null,
      blocked: "",
    });
    if (!s.stats.automationReached)
      s.stats.automationReached =
        a.job === "farmer" ||
        farmJobs.every((job) => s.workers.some((worker) => worker.job === job));
    return "";
  }
  if (a.type === "fire") {
    const i = s.workers.findIndex((w) => w.id === a.id);
    if (i < 0) return "対象の係がいません";
    s.workers.splice(i, 1);
    return "";
  }
  if (a.type === "research")
    return a.crop === "mash" || a.crop === "thorn"
      ? unlockSkill(s, a.crop)
      : "研究対象が無効です";
  if (a.type === "planBeds") {
    if (!s.unlocked.includes(a.crop)) return "先に研究してください";
    if (
      !a.indices.length ||
      a.indices.some((index) => !Number.isInteger(index) || !s.plots[index])
    )
      return "範囲に畑がありません";
    for (const index of a.indices) s.plots[index].plan = a.crop;
    return "";
  }
  if (a.type === "plan") {
    const plots = s.plots.map((p) => point(p.tile));
    if (!s.unlocked.includes(a.crop)) return "先に研究してください";
    if (a.all) {
      s.plots.forEach((p) => (p.plan = a.crop));
      return "";
    }
    if (!plots[a.from] || !plots[a.to]) return "畑の範囲が無効です";
    const [x, y] = plots[a.from],
      [endX, endY] = plots[a.to];
    plots.forEach(([u, v], i) => {
      if ((u - x) * (u - endX) <= 0 && (v - y) * (v - endY) <= 0)
        s.plots[i].plan = a.crop;
    });
    return "";
  }
  if (a.type === "sortieMode") {
    if (!sortieModes.includes(a.mode)) return "出撃モードが無効です";
    if (s.result === "fight") return "戦闘終了までお待ちください";
    delete s.recoveryWait;
    s.sortieMode = a.mode;
    return "";
  }
  if (a.type === "stopSortie") {
    delete s.recoveryWait;
    s.sortieStopped = true;
    s.restart = 0;
    return "";
  }
  if (a.type === "wave" || a.type === "selectWave") {
    if (
      !Number.isInteger(a.wave) ||
      a.wave < 1 ||
      a.wave > Math.min(maxWave, s.best + 1)
    )
      return "未解放のWaveです";
    if (s.result === "fight") return "戦闘終了までお待ちください";
    delete s.recoveryWait;
    if (a.type === "selectWave") {
      s.wave = a.wave;
      s.result = "idle";
      s.gateHP = gate.hp;
      s.preparing = s.sortieStopped || !s.restart;
      return "";
    }
    s.sortieStopped = false;
    begin(s, a.wave);
    return "";
  }
  if (a.type !== "plant" && a.type !== "water" && a.type !== "harvest")
    return manage(s, a);
  const p = s.plots[a.index];
  if (!p) return "畑を選んでください";
  if (a.type === "plant") {
    if (p.stage !== "empty") return "空いた畑を選んでください";
    const money = goldValue(s.money);
    const emergency = rescue(s, offline && farmOnly);
    let kind = emergency ? "slime" : farmer && parentSeed(s) ? "mash" : p.plan;
    if (
      offline &&
      !emergency &&
      money >= farm.price &&
      money < crops[kind].price &&
      !hasReinforcements(s)
    )
      kind = "slime";
    if (offline && !emergency && preservesProductionFunds(s, crops[kind].price))
      return "離席中の資金温存";
    if (emergency && !farmOnly) {
      s.wave = 1;
      s.result = "idle";
      s.enemies = [];
      delete s.legacyBattle;
      s.restart = 0;
      s.gateHP = gate.hp;
      s.preparing = true;
      s.sortieMode = "single";
      s.sortieStopped = true;
    } else if (!emergency && money < crops[kind].price)
      return "資金不足です。育成・出撃を進めましょう";
    else if (!emergency) funds(s, "seed", crops[kind].price);
    p.seedCost = emergency ? 0 : crops[kind].price;
    p.emergency = emergency;
    p.crop = kind;
    p.stage = "seed";
  } else if (a.type === "water") {
    if (p.stage !== "seed") return "種まき済みの畑に水をやりましょう";
    p.stage = "wet";
    const level = s.sites.find((b) => b.tile === p.tile)!.level;
    p.left = p.growth = Math.ceil(crops[p.crop].grow / level);
  } else if (a.type === "harvest") {
    if (p.stage !== "ready") return "成長が完了した畑を選んでください";
    const error = space(s, a.index);
    if (error) return error;
    const [x, y] = point(p.tile);
    const cost = p.seedCost === undefined ? undefined : { gold: p.seedCost };
    const u = { ...newAlly(s, p.crop, x, y, cost), home: p.tile };
    delete p.seedCost;
    recordProduction(s, p.crop);
    if (wants(s, a.index)) s.held.push(u);
    else {
      routeParent(s, u);
      s.units.push(u);
    }
    p.stage = "empty";
    if (
      !farmOnly &&
      s.units.some((u) => u.ranch === undefined) &&
      s.result === "idle" &&
      !s.best &&
      s.wave === 1 &&
      !s.sortieStopped &&
      !s.preparing
    ) {
      if (s.tutorial === "intro") s.tutorial = "follow";
      begin(s, s.wave);
    }
  } else return "無効な操作です";
  for (const w of s.workers) if (w.target === a.index) release(w);
  return "";
}
function gain(s: State, kind: "bounty" | "bonus", n: Gold, message: string) {
  funds(s, kind, n);
  s.notice = message + " ＋" + displayGold(n) + " G";
  s.noticeUntil = s.clock + 20;
}
function battlePoint({ id, x, y }: { id?: number; x: number; y: number }) {
  return { id, x, y };
}
function hit(u: Unit, damage: number) {
  const before = u.hp;
  u.hp = Math.max(0, u.hp - damage);
  u.hit = 3;
  return before - u.hp;
}
function enemyHit(s: State, target: Unit, attack: number, element: string) {
  const damage = hit(
    target,
    Math.min(
      maxWave,
      Math.max(
        1,
        Math.floor(attack * multiplier(element, affinity[target.crop])),
      ),
    ),
  );
  if (!target.hp) {
    s.souls[target.crop]++;
    s.fallen++;
  }
  return damage;
}
function walk(u: Unit, x: number, y: number, speed: number) {
  if (u.x === x && u.y === y) return;
  const dist = Math.hypot(x - u.x, y - u.y);
  if (dist <= speed) {
    u.x = x;
    u.y = y;
    return;
  }
  const ratio = speed / dist;
  u.x += (x - u.x) * ratio;
  u.y += (y - u.y) * ratio;
}
function deliverParents(s: State) {
  let ranches: Map<number, State["sites"][number]> | undefined;
  for (const site of s.sites)
    if (needsParent(site)) (ranches ??= new Map()).set(site.tile, site);
  if (!ranches) {
    for (const ally of s.units) if (ally.ranch !== undefined) delete ally.ranch;
    return;
  }
  const inbound = new Set<number>();
  const capacity = Math.max(0, holdLimit(s) - s.held.length);
  for (const ally of s.units) {
    if (ally.ranch === undefined) continue;
    if (
      !ranches.has(ally.ranch) ||
      inbound.has(ally.ranch) ||
      inbound.size >= capacity
    )
      delete ally.ranch;
    else inbound.add(ally.ranch);
  }
  const staffed = s.workers.some((w) => w.job === "ranch");
  const vacancies = [...ranches.values()].filter(
    (b) => (staffed || b.batch?.seeking) && !inbound.has(b.tile),
  );
  let room = capacity - inbound.size;
  const delivered = new Set<number>();
  for (const ally of s.units) {
    if (
      ally.ranch === undefined &&
      room &&
      vacancies.length &&
      ally.crop === "mash" &&
      ally.x < gate.x
    ) {
      ally.ranch = vacancies.shift()!.tile;
      room--;
    }
    if (ally.ranch === undefined) continue;
    const site = ranches.get(ally.ranch);
    if (!site?.batch) continue;
    const [x, y] = point(site.tile);
    walk(ally, x, y, fighters[ally.crop].speed);
    if (Math.hypot(ally.x - x, ally.y - y) > 0.01) continue;
    delete ally.ranch;
    site.batch.parent = ally;
    site.batch.seeking = false;
    delivered.add(ally.id);
  }
  if (delivered.size) s.units = s.units.filter((u) => !delivered.has(u.id));
}

// Give each unit a reproducible route while keeping forward speed and combat range.
function approach(u: Unit, x: number, speed: number) {
  walk(u, x, u.y, speed);
  const phase = (u.id * 2.399963) % (2 * Math.PI);
  const spread = Math.min(1, Math.max(0, (u.x - gate.x) / 2));
  const targetY =
    gate.y +
    spread *
      (Math.sin(u.x * 0.8 + phase) * 0.95 + Math.sin(u.x * 1.6 - phase) * 0.35);
  u.y += Math.max(-speed, Math.min(speed, targetY - u.y));
}
function nearest(
  from: Unit,
  targets: Unit[],
  eligible?: (target: Unit) => boolean,
) {
  let closest: Unit | undefined;
  let distance = Infinity;
  for (const target of targets) {
    if (target.hp <= 0 || (eligible && !eligible(target))) continue;
    const gap = Math.abs(target.x - from.x);
    if (gap === 0) return target;
    if (gap >= distance) continue;
    closest = target;
    distance = gap;
  }
  return closest;
}
export function tick(
  s: State,
  farmOnly = false,
  show?: BattleListener,
  awayWave?: number,
  now = Infinity,
  researchBonus = awayWave === undefined ? 5 * boost(s.shop, "wisdom", now) : 0,
) {
  s.clock++;
  expireAllies(s, !farmOnly && s.result === "fight");
  if (s.drops.some((item) => item.expires <= s.clock))
    s.drops = s.drops.filter((item) => {
      if (item.expires > s.clock) return true;
      if (item.soul === null) s.discardedMaterials++;
      return false;
    });
  transport(s);
  const production = productionSteps(
    s.shop,
    now,
    passivePercent(s, "production"),
  );
  advanceLab(s, awayWave === undefined ? 5 : 2, production, researchBonus);
  growVillage(s, production);
  advanceFactories(s, production);
  advanceMines(s, production);
  syncAllocation(s);
  startBasicFactories(s);
  for (const p of s.plots) {
    if (p.stage !== "wet") continue;
    p.left = Math.max(0, p.left - production);
    if (!p.left) p.stage = "ready";
  }
  if (s.workers.length)
    work(
      s,
      rescue(s, farmOnly && awayWave !== undefined),
      (type, index, manager) =>
        isFactory(type)
          ? startFactory(s, s.sites[index - s.plots.length], true)
          : special(type)
            ? command(
                s,
                {
                  type: "tend",
                  tile: s.sites[index - s.plots.length].tile,
                  automatic: true,
                },
                farmOnly || awayWave !== undefined,
                false,
                awayWave !== undefined,
              )
            : command(
                s,
                { type, index },
                farmOnly || awayWave !== undefined,
                manager,
                awayWave !== undefined,
              ),
      awayWave !== undefined,
    );
  if (s.lab.auto || Object.keys(s.logistics.auto).length)
    for (const material of materials)
      if (autoSelling(s, material)) sellMaterial(s, material, true);
  deliverParents(s);
  if (farmOnly) {
    delete s.recoveryWait;
    for (const u of s.units)
      if (u.ranch === undefined && (s.result !== "fight" || u.x < gate.x))
        walk(u, gate.x, gate.y, fighters[u.crop].speed);
    return;
  }
  let waiting = false;
  if (s.restart > 1) s.restart--;
  else if (s.restart === 1) {
    const wave = awayWave ?? scheduledBattle(s);
    const needed = s.result === "lost" ? s.recovery.minimum : 1;
    if (!wave) s.restart = 0;
    else {
      const army = sortieCount(s);
      if (army >= needed) {
        if (s.result === "lost") {
          s.sortieMode = "repeat";
          s.notice = `敗北から復帰。Wave ${waveLabel(wave)} の自動周回に切り替えました`;
          s.noticeUntil = s.clock + 45;
        }
        begin(s, wave, true);
      } else if (s.result === "lost" && recoveryWave(s)) {
        waiting = true;
        const wait = (s.recoveryWait ??= { ticks: 0, peak: 0 });
        wait.ticks = Math.min(wait.ticks + 1, recoveryWaitLimit);
        wait.peak = Math.max(wait.peak, army);
      }
    }
  }
  if (!waiting) delete s.recoveryWait;
  for (const u of s.units) {
    if (u.cool) u.cool--;
    if (u.hit) u.hit--;
  }
  if (s.result !== "fight") {
    for (const u of s.units)
      if (u.ranch === undefined)
        walk(u, gate.x, gate.y, fighters[u.crop].speed);
    return;
  }
  const def = battleDefinition(s);
  const courage = boost(s.shop, "courage", now);
  const fortune = boost(s.shop, "fortune", now) + passivePercent(s, "bounty");
  for (const enemy of s.enemies) {
    if (enemy.cool) enemy.cool--;
    if (enemy.hit) enemy.hit--;
  }
  const supports = s.units.filter(
    (u) =>
      (u.crop === "forge" || u.crop === "mist" || u.crop === "turtle") &&
      u.ranch === undefined &&
      u.x >= gate.x &&
      u.hp > 0,
  );
  const tanks = s.units.filter(
    (u) => fighters[u.crop].role === "タンク" && u.x >= gate.x,
  );
  const front = tanks.reduce((x, tank) => Math.max(x, tank.x), gate.x);
  for (const u of s.units) {
    if (u.ranch !== undefined) continue;
    const stats = fighters[u.crop];
    if (u.x < gate.x) {
      walk(u, gate.x, gate.y, stats.speed);
      continue;
    }
    u.deployed = true;
    const lane =
      (u.id % supportRules.lanes) - Math.floor(supportRules.lanes / 2);
    const offset = gate.y + lane * supportRules.laneWidth - u.y;
    u.y += Math.max(-stats.speed, Math.min(stats.speed, offset));
    if (stats.role === "回復" && !u.cool) {
      const ally = nearest(
        u,
        s.units,
        (t) =>
          t.x >= gate.x &&
          t.hp < maxAllyHP(s, t.crop) &&
          Math.abs(t.x - u.x) <= stats.range,
      );
      if (ally) {
        const before = ally.hp;
        const maximum = maxAllyHP(s, ally.crop);
        const heal =
          u.crop === "queen"
            ? Math.max(1, Math.floor((maximum * supportRules.starHeal) / 100))
            : flowerHealing(s.lab.era, s.frontierLevel);
        ally.hp = Math.min(maximum, ally.hp + heal);
        show?.({
          kind: "heal",
          from: battlePoint(u),
          to: battlePoint(ally),
          amount: ally.hp - before,
        });
        u.cool = stats.interval;
        continue;
      }
    }
    const e = nearest(u, s.enemies);
    if (!e) continue;
    const limit =
      fighters[u.crop].role === "タンク" || !tanks.length
        ? Infinity
        : front - (stats.range > 1 ? 2 : 0.15);
    if (Math.abs(e.x - u.x) > stats.range)
      walk(u, Math.max(gate.x, Math.min(e.x, limit)), u.y, stats.speed);
    else if (!u.cool) {
      const elementFactor = multiplier(affinity[u.crop], def.element);
      const forged = supportNear(supports, "forge", u);
      const damage = hit(
        e,
        allyAttack(s, u.crop, {
          element: elementFactor,
          forged,
          potion: courage,
        }),
      );
      u.cool = stats.interval;
      const bounty = e.hp
        ? undefined
        : rewardKill(s, e, u.crop, def.bounty, fortune);
      show?.({
        kind: "damage",
        from: battlePoint(u),
        to: battlePoint(e),
        amount: damage,
        ranged: stats.range > 1,
        advantage: elementFactor > 1,
        defeated: !e.hp,
        gold: bounty,
      });
    }
  }
  s.enemies = s.enemies.filter((e) => e.hp);
  for (const e of s.enemies) {
    const kind = e.enemy ?? "sprig";
    const profile = enemies[kind];
    const attack = s.legacyBattle
      ? combatValue(def.damage, profile.damage)
      : enemyDamage(def, s.wave, kind);
    const area = s.legacyBattle ? undefined : enemyArea(kind, s.wave);
    if (e.windup && area) {
      if (s.clock < e.windup.until) continue;
      const center = e.windup;
      delete e.windup;
      const victims = s.units.filter(
        (u) =>
          u.hp > 0 &&
          u.x >= gate.x &&
          u.ranch === undefined &&
          (center.x - u.x) ** 2 + (center.y - u.y) ** 2 <= area.radius ** 2,
      );
      const primary = center.gate
        ? undefined
        : victims.reduce<Unit | undefined>(
            (closest, u) =>
              !closest ||
              Math.hypot(center.x - u.x, center.y - u.y) <
                Math.hypot(center.x - closest.x, center.y - closest.y)
                ? u
                : closest,
            undefined,
          );
      const power = enemyPower(attack, e, supports);
      if (center.gate) hitGate(s, e, power, show);
      for (const victim of victims) {
        const amount =
          victim === primary
            ? power
            : power *
              area.falloff *
              (supportNear(supports, "turtle", victim)
                ? (100 - supportRules.turtleGuard) / 100
                : 1);
        strike(s, e, victim, amount, def.element, profile.range > 1, show);
      }
      e.cool = profile.interval;
      continue;
    }
    const guard = nearest(
      e,
      tanks,
      (t) => Math.abs(e.x - t.x) <= profile.range,
    );
    const target =
      guard ??
      nearest(e, s.units, (u) => u.x >= gate.x && u.ranch === undefined);
    const x = target?.x ?? gate.x;
    if (Math.abs(e.x - x) > profile.range) approach(e, x, profile.speed);
    else if (!e.cool) {
      if (area)
        e.windup = {
          x,
          y: target?.y ?? gate.y,
          until: s.clock + area.windup,
          gate: !target,
        };
      else {
        const power = enemyPower(attack, e, supports);
        if (target)
          strike(s, e, target, power, def.element, profile.range > 1, show);
        else hitGate(s, e, power, show);
        e.cool = profile.interval;
      }
    }
  }
  s.units = s.units.filter((u) => u.hp);
  settleBattle(s, def, show);
}

function supportNear(supports: Unit[], species: Species, target: Unit) {
  return supports.some(
    (u) =>
      u.crop === species &&
      u.hp > 0 &&
      (u.x - target.x) ** 2 + (u.y - target.y) ** 2 <= supportRules.radius ** 2,
  );
}
function enemyPower(base: number, e: Unit, supports: Unit[]) {
  return supportNear(supports, "mist", e)
    ? Math.max(1, Math.floor((base * (100 - supportRules.mistWeakness)) / 100))
    : base;
}
function strike(
  s: State,
  enemy: Unit,
  target: Unit,
  attack: number,
  element: string,
  ranged: boolean,
  show?: BattleListener,
) {
  const amount = enemyHit(s, target, attack, element);
  show?.({
    kind: "damage",
    from: battlePoint(enemy),
    to: battlePoint(target),
    amount,
    ranged,
    defeated: !target.hp,
  });
}
function hitGate(s: State, enemy: Unit, attack: number, show?: BattleListener) {
  const before = s.gateHP;
  s.gateHP = Math.max(0, s.gateHP - attack);
  if (s.gateHP < before)
    show?.({
      kind: "damage",
      from: battlePoint(enemy),
      to: battlePoint(gate),
      amount: before - s.gateHP,
    });
}

function rewardKill(
  s: State,
  enemy: Unit,
  species: Species | undefined,
  base: Gold,
  fortune: number,
) {
  drop(s, enemy, null);
  const kind =
    enemy.enemy ??
    (bossWave(s.wave) && battleDefinition(s).count === 1 ? "warden" : "sprig");
  recordKill(s, species, kind);
  const firstBoss =
    kind === "warden" &&
    bossWave(s.wave) &&
    s.wave > s.best &&
    s.renown.unclearedBoss !== s.wave;
  if (firstBoss) s.renown.unclearedBoss = s.wave;
  let bounty = base;
  if (fortune) {
    const scaled =
      goldValue(base) * BigInt(fortune) + BigInt(s.shop.bountyCarry);
    const extra = scaled / 100n;
    s.shop.bountyCarry = Number(scaled % 100n);
    s.battleBountyExtra = (goldValue(s.battleBountyExtra) + extra).toString();
    bounty = goldAmount(goldValue(base) + extra);
  }
  gain(s, "bounty", bounty, "討伐");
  if (firstBoss) s.notice += "　討伐の証 ＋1";
  return bounty;
}

function tapEnemy(s: State, id: number, now: number, show?: BattleListener) {
  if (
    s.result !== "fight" ||
    !Number.isSafeInteger(now) ||
    now < s.tapReadyAt ||
    now > Number.MAX_SAFE_INTEGER - tapRules.cooldownMs
  )
    return "タップ攻撃準備中";
  const index = s.enemies.findIndex((e) => e.id === id && e.hp > 0);
  if (index < 0) return "敵が見つかりません";
  const enemy = s.enemies[index];
  s.tapReadyAt = now + tapRules.cooldownMs;
  s.tappedBattle = true;
  const amount = hit(enemy, tapDamage(s));
  const def = battleDefinition(s);
  let gold: Gold | undefined;
  if (!enemy.hp) {
    s.enemies.splice(index, 1);
    gold = rewardKill(
      s,
      enemy,
      undefined,
      def.bounty,
      boost(s.shop, "fortune", now) + passivePercent(s, "bounty"),
    );
  }
  show?.({
    kind: "damage",
    from: battlePoint(enemy),
    to: battlePoint(enemy),
    amount,
    defeated: !enemy.hp,
    gold,
  });
  settleBattle(s, def, show);
  return "";
}

function settleBattle(
  s: State,
  def: ReturnType<typeof battleDefinition>,
  show?: BattleListener,
) {
  if (!s.gateHP) {
    s.enemies = [];
    delete s.legacyBattle;
    if (s.tutorial === "follow") s.tutorial = "manual";
    s.result = "lost";
    s.lastDefeatedWave = s.wave;
    if (s.sortieMode === "single") s.sortieStopped = true;
    recordWaveResult(s, false);
    s.preparing = true;
    s.restart = recoveryWave(s) ? waveDelay : 0;
  } else if (!s.enemies.length) {
    delete s.legacyBattle;
    if (s.tutorial !== "skip" && s.workers.length) s.tutorial = "done";
    else if (s.tutorial === "follow") s.tutorial = "manual";
    s.result = "won";
    recordWaveResult(s, true);
    s.lastCleared = s.wave;
    const first = s.wave > s.best;
    if (first) {
      s.best = s.wave;
      if (s.renown.unclearedBoss <= s.best) s.renown.unclearedBoss = 0;
      gain(s, "bonus", def.bonus, "初攻略");
    }
    const clearedWave = s.wave;
    if (s.sortieMode === "single") {
      s.wave = Math.min(maxWave, clearedWave + 1, s.best + 1);
      s.sortieStopped = true;
    }
    s.restart = nextBattle(s) ? waveDelay : 0;
    show?.({
      kind: "victory",
      wave: clearedWave,
      defeated: def.count,
      bounty: goldAmount(
        BigInt(def.count) * goldValue(def.bounty) +
          goldValue(s.battleBountyExtra),
      ),
      first,
      bonus: first ? def.bonus : 0,
    });
  }
}
