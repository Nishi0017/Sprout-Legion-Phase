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
import { hasSkill, unlockSkill } from "./skills";
import { frontierFactor, maxAllyHP, studyFrontier } from "./frontier";
import { expireAllies, newAlly } from "./allies";
import {
  defaultRecovery,
  recoveryMaximum,
  recoveryModes,
  recoveryWave,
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
import { labRules } from "../content/life";
import {
  growVillage,
  parentSeed,
  routeParent,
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
  fieldCapacity,
  maxFieldMaterials,
  lastStoryWave,
  maxWave,
  waveDelay,
  gate,
} from "../content/rules";
import { hireCost, release, work, type Worker } from "./workers";
export type Tool = keyof typeof jobs;
export type Job = Tool | Method | "farmer";
type Action =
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
  | { type: "repeat" };
export type Unit = {
  home?: number;
  expires?: number;
  enemy?: EnemyKind;
  ranch?: number;
  crop: Species;
  id: number;
  x: number;
  y: number;
  hp: number;
  cool: number;
  hit: number;
};
export type State = ReturnType<typeof village> &
  ReturnType<typeof estate> & {
    tutorial: Tutorial;
    awayWave: number;
    recovery: RecoveryPolicy;
    frontierLevel: number;
    skills: SkillId[];
    lastCleared: number;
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
    repeat: boolean;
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
    awayWave: -1,
    recovery: { ...defaultRecovery },
    frontierLevel: 0,
    skills: [],
    lastCleared: 0,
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
    repeat: false,
    clock: 0,
    notice: "",
    noticeUntil: 0,
    restart: 0,
    preparing: false,
  };
}
export function rescue(s: State) {
  return (
    goldValue(s.money) < farm.price &&
    !s.held.length &&
    !s.stock &&
    !groundMaterials(s) &&
    !s.cart.load &&
    !s.units.length &&
    s.plots.every((p) => p.stage === "empty")
  );
}
function unit(s: State, x: number, y: number, hp: number): Unit {
  return { crop: "slime", id: s.nextId++, x, y, hp, cool: 0, hit: 0 };
}
export function battleDefinition(s: State) {
  return s.legacyBattle
    ? previousWaveDefinition(s.wave)
    : waveDefinition(s.wave);
}
export function full(s: State, w: number, reserved = 0) {
  const pending = groundMaterials(s) + waveDefinition(w).count;
  return (
    pending > fieldCapacity(w) ||
    pending + reserved >
      (w <= lastStoryWave && reserved <= economy.buffer
        ? economy.buffer
        : maxFieldMaterials)
  );
}
export function nextBattle(s: State) {
  return s.repeat ? s.wave : s.wave < maxWave ? s.wave + 1 : null;
}
function begin(s: State, w: number) {
  if (full(s, w))
    return "戦場の素材枠不足。素材を回収するか、消えるまでお待ちください";
  delete s.legacyBattle;
  s.wave = w;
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
): string {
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
  if (a.type === "lab") {
    const error = operate(s, a.task);
    if (
      !error &&
      a.task === "collect" &&
      !farmOnly &&
      s.result === "idle" &&
      !s.preparing
    )
      begin(s, s.wave);
    return error;
  }
  if (
    a.type === "advance" ||
    a.type === "study" ||
    a.type === "craft" ||
    a.type === "tend" ||
    a.type === "pauseSite" ||
    a.type === "retire"
  ) {
    const count = s.units.length;
    const error = villageCommand(s, a);
    if (!error && "tile" in a) {
      const target =
        s.plots.length + s.sites.findIndex((b) => b.tile === a.tile);
      for (const w of s.workers) if (w.target === target) release(w);
      if (
        !farmOnly &&
        s.units.length > count &&
        s.result === "idle" &&
        !s.preparing
      )
        begin(s, s.wave);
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
    if (
      special(a.job)
        ? !s.studies.includes(a.job)
        : a.job !== "farmer" && !Object.hasOwn(jobs, a.job)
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
  if (a.type === "repeat") {
    s.repeat = !s.repeat;
    if (s.result === "won") s.restart = nextBattle(s) ? waveDelay : 0;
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
    if (a.type === "selectWave") {
      s.wave = a.wave;
      s.result = "idle";
      s.gateHP = gate.hp;
      s.restart = 0;
      s.preparing = true;
      return "";
    }
    return begin(s, a.wave) ?? "";
  }
  if (a.type !== "plant" && a.type !== "water" && a.type !== "harvest") {
    const error = manage(s, a);
    if (
      !error &&
      !farmOnly &&
      a.type === "reserve" &&
      s.units.length &&
      s.result === "idle" &&
      !s.preparing
    )
      begin(s, s.wave);
    return error;
  }
  const p = s.plots[a.index];
  if (!p) return "畑を選んでください";
  if (a.type === "plant") {
    if (p.stage !== "empty") return "空いた畑を選んでください";
    const money = goldValue(s.money);
    const emergency = rescue(s);
    const kind = emergency
      ? "slime"
      : farmer && parentSeed(s)
        ? "mash"
        : p.plan;
    if (emergency && !farmOnly) {
      s.wave = 1;
      s.result = "idle";
      s.enemies = [];
      delete s.legacyBattle;
      s.restart = 0;
      s.gateHP = gate.hp;
      s.preparing = false;
    } else if (!emergency && money < crops[kind].price)
      return "資金不足です。育成・出撃を進めましょう";
    else if (!emergency) funds(s, "seed", crops[kind].price);
    p.emergency = money < farm.price;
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
    const u = { ...newAlly(s, p.crop, x, y), home: p.tile };
    recordProduction(s, p.crop);
    if (wants(s, a.index)) s.held.push(u);
    else {
      routeParent(s, u);
      s.units.push(u);
      if (!s.best && s.tutorial === "intro" && !farmOnly) s.tutorial = "follow";
    }
    p.stage = "empty";
    if (
      !farmOnly &&
      s.units.some((u) => u.ranch === undefined) &&
      s.result === "idle" &&
      !s.preparing
    )
      begin(s, s.wave);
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
  const dist = Math.hypot(x - u.x, y - u.y);
  if (!dist) return;
  const ratio = Math.min(1, speed / dist);
  u.x += (x - u.x) * ratio;
  u.y += (y - u.y) * ratio;
}
function deliverParents(s: State) {
  if (!s.sites.some((b) => b.kind === "ranch")) {
    for (const ally of s.units) if (ally.ranch !== undefined) delete ally.ranch;
    return;
  }
  const delivered = new Set<number>();
  for (const ally of s.units) {
    if (ally.ranch === undefined) routeParent(s, ally);
    if (ally.ranch === undefined) continue;
    const site = s.sites.find(
      (b) => b.tile === ally.ranch && b.kind === "ranch",
    );
    if (!site?.batch || site.batch.parent || site.batch.paused) {
      delete ally.ranch;
      continue;
    }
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
) {
  s.clock++;
  expireAllies(s);
  if (s.drops.some((item) => item.expires <= s.clock))
    s.drops = s.drops.filter((item) => item.expires > s.clock);
  transport(s);
  advanceLab(s);
  growVillage(s);
  for (const p of s.plots)
    if (p.stage === "wet" && --p.left === 0) p.stage = "ready";
  if (s.workers.length)
    work(s, rescue(s), (type, index, manager) =>
      special(type)
        ? command(
            s,
            {
              type: "tend",
              tile: s.sites[index - s.plots.length].tile,
              automatic: true,
            },
            farmOnly || awayWave !== undefined,
          )
        : command(
            s,
            { type, index },
            farmOnly || awayWave !== undefined,
            manager,
          ),
    );
  deliverParents(s);
  if (farmOnly) return;
  if (s.result === "lost") {
    if (s.restart > 0) s.restart--;
    const wave = recoveryWave(s);
    if (
      wave &&
      !s.restart &&
      (awayWave === undefined || wave === awayWave) &&
      s.units.filter((u) => u.ranch === undefined).length >=
        s.recovery.minimum &&
      !full(s, wave)
    ) {
      begin(s, wave);
      if (s.recovery.mode === "fallback") s.repeat = true;
    }
  } else if (s.restart > 0 && --s.restart === 0) {
    const wave =
      s.result === "won"
        ? nextBattle(s)
        : s.result === "idle" && !s.preparing
          ? s.wave
          : null;
    if (wave && begin(s, wave)) s.restart = 1;
  }
  const def = battleDefinition(s);
  for (const u of [...s.units, ...s.enemies]) {
    if (u.cool) u.cool--;
    if (u.hit) u.hit--;
  }
  const present = (crop: Species) =>
    s.units.some((u) => u.crop === crop && u.x >= gate.x && u.hp > 0);
  const boost = present("forge") ? labRules.boost : 0;
  const strength = frontierFactor(s.frontierLevel);
  const thornBoost = hasSkill(s, "thornVolley") ? 2 : 0;
  const tanks = s.units.filter(
    (u) => fighters[u.crop].role === "タンク" && u.x >= gate.x,
  );
  const front = tanks.reduce((x, tank) => Math.max(x, tank.x), gate.x);
  for (const u of s.units) {
    if (u.ranch !== undefined) continue;
    const stats = fighters[u.crop];
    if (u.x < gate.x || s.result !== "fight") {
      walk(u, gate.x, gate.y, stats.speed);
      continue;
    }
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
        ally.hp = Math.min(maxAllyHP(s, ally.crop), ally.hp + labRules.heal);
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
      approach(u, Math.max(gate.x, Math.min(e.x, limit)), stats.speed);
    else if (!u.cool) {
      const elementFactor = multiplier(affinity[u.crop], def.element);
      const damage = hit(
        e,
        Math.min(
          maxWave,
          Math.max(
            1,
            Math.floor(
              (stats.damage +
                (u.crop === "thorn" ? thornBoost : 0) +
                s.power +
                s.frontierLevel +
                boost) *
                strength *
                elementFactor,
            ),
          ),
        ),
      );
      u.cool = stats.interval;
      if (!e.hp) {
        drop(s, e, null);
        recordKill(s, u.crop, e.enemy);
        gain(s, "bounty", def.bounty, "討伐");
      }
      show?.({
        kind: "damage",
        from: battlePoint(u),
        to: battlePoint(e),
        amount: damage,
        ranged: stats.range > 1,
        advantage: elementFactor > 1,
        defeated: !e.hp,
        gold: !e.hp ? def.bounty : undefined,
      });
    }
  }
  if (s.result !== "fight") return;
  s.enemies = s.enemies.filter((e) => e.hp);
  for (const e of s.enemies) {
    const kind = e.enemy ?? "sprig";
    const profile = enemies[kind];
    const attack = s.legacyBattle
      ? combatValue(def.damage, profile.damage)
      : enemyDamage(def, s.wave, kind);
    const guard = nearest(
      e,
      tanks,
      (t) => Math.abs(e.x - t.x) <= profile.range,
    );
    const target = guard ?? nearest(e, s.units, (u) => u.x >= gate.x);
    const x = target?.x ?? gate.x;
    if (Math.abs(e.x - x) > profile.range) approach(e, x, profile.speed);
    else if (!e.cool) {
      if (target) {
        const weakness = present("mist") ? labRules.weak : 0;
        const area = s.legacyBattle ? undefined : enemyArea(kind, s.wave);
        const damage = enemyHit(s, target, attack - weakness, def.element);
        if (area)
          for (const other of s.units)
            if (
              other !== target &&
              other.hp > 0 &&
              other.x >= gate.x &&
              (target.x - other.x) ** 2 + (target.y - other.y) ** 2 <=
                area.radius ** 2
            )
              enemyHit(
                s,
                other,
                (attack - weakness) * area.falloff,
                def.element,
              );
        show?.({
          kind: "damage",
          from: battlePoint(e),
          to: battlePoint(target),
          amount: damage,
          radius: area?.radius,
          ranged: profile.range > 1,
          defeated: !target.hp,
        });
      } else {
        const before = s.gateHP;
        s.gateHP = Math.max(0, s.gateHP - attack);
        if (s.gateHP < before)
          show?.({
            kind: "damage",
            from: battlePoint(e),
            to: battlePoint(gate),
            amount: before - s.gateHP,
          });
      }
      e.cool = profile.interval;
    }
  }
  s.units = s.units.filter((u) => u.hp);
  if (!s.gateHP) {
    s.enemies = [];
    delete s.legacyBattle;
    if (s.tutorial === "follow") s.tutorial = "manual";
    s.result = "lost";
    s.preparing = true;
    s.restart = recoveryWave(s) ? waveDelay : 0;
  } else if (!s.enemies.length) {
    delete s.legacyBattle;
    if (s.tutorial !== "skip" && s.workers.length) s.tutorial = "done";
    else if (s.tutorial === "follow") s.tutorial = "manual";
    s.result = "won";
    s.lastCleared = s.wave;
    const first = s.wave > s.best;
    if (first) {
      s.best = s.wave;
      gain(s, "bonus", def.bonus, "初攻略");
    }
    s.restart = nextBattle(s) ? waveDelay : 0;
    show?.({
      kind: "victory",
      wave: s.wave,
      defeated: def.count,
      bounty: goldAmount(BigInt(def.count) * goldValue(def.bounty)),
      first,
      bonus: first ? def.bonus : 0,
    });
  }
}
