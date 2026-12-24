import { maxAllyHP, studyFrontier } from "./frontier";
import {
  defaultRecovery,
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
  active,
  entrance,
  manage,
  transport,
  wants,
  space,
  dispatch,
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
  housing,
  obstacles,
  type Crop,
  foe,
  waveDefinition,
  maxWave,
  waveDelay,
  gate,
} from "../content/rules";
import { hireCost, release, work, type Worker } from "./workers";
export type Tool = keyof typeof jobs;
export type Job = Tool | Method;
type Action =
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
    lastCleared: number;
    money: string;
    stats: Statistics;
    workers: Worker[];
    blocked: number[];
    unlocked: Crop[];
    plots: ReturnType<typeof bed>[];
    units: Unit[];
    queue: Unit[];
    enemies: Unit[];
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
    lastCleared: 0,
    money: String(farm.gold),
    stats: statistics(),
    workers: [],
    blocked: [33, 14, ...plots.map(([x, y]) => y * 8 + x)],
    unlocked: ["slime"],
    plots: plots.map(([x, y]) => bed(y * 8 + x)),
    units: [],
    queue: [],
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
    !s.queue.length &&
    s.plots.every((p) => p.stage === "empty")
  );
}
function unit(s: State, x: number, y: number, hp: number): Unit {
  return { crop: "slime", id: s.nextId++, x, y, hp, cool: 0, hit: 0 };
}
export function full(s: State, w: number) {
  return groundMaterials(s) + waveDefinition(w).count > economy.buffer;
}
export function nextBattle(s: State) {
  return s.repeat ? s.wave : s.wave < maxWave ? s.wave + 1 : null;
}
function begin(s: State, w: number) {
  if (full(s, w))
    return "戦場の素材枠不足。素材を回収するか、消えるまでお待ちください";
  s.wave = w;
  s.gateHP = gate.hp;
  s.result = "fight";
  s.restart = 0;
  s.preparing = false;
  const def = waveDefinition(w);
  s.enemies = Array.from({ length: def.count }, (_, i) =>
    unit(s, foe.spawn + i * foe.spacing, gate.y, def.hp),
  );
}
export function command(s: State, a: Action, farmOnly = false): string {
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
    if (!Number.isInteger(a.minimum) || a.minimum < 1 || a.minimum > active(s))
      return "再出撃の必要数は軍団上限以内で選んでください";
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
      special(a.job) ? !s.studies.includes(a.job) : !Object.hasOwn(jobs, a.job)
    )
      return "職種が無効です";
    if (residents(s) >= beds(s)) return "住宅が満員です";
    const price = hireCost(s, a.job);
    if (goldValue(s.money) < goldValue(price))
      return "雇用資金が不足しています";
    funds(s, "hire", price);
    if (s.best && s.tutorial !== "skip") s.tutorial = "done";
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
      s.stats.automationReached = farmJobs.every((job) =>
        s.workers.some((worker) => worker.job === job),
      );
    return "";
  }
  if (a.type === "fire") {
    const i = s.workers.findIndex((w) => w.id === a.id);
    if (i < 0) return "対象の係がいません";
    s.workers.splice(i, 1);
    return "";
  }
  if (a.type === "research") {
    if (!Object.hasOwn(crops, a.crop) || s.unlocked.includes(a.crop))
      return "研究対象が無効です";
    const price = crops[a.crop].research;
    if (goldValue(s.money) < price) return "研究資金が不足しています";
    funds(s, "research", price);
    s.unlocked.push(a.crop);
    return "";
  }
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
    const kind = emergency ? "slime" : p.plan;
    if (emergency && !farmOnly) {
      s.wave = 1;
      s.result = "idle";
      s.enemies = [];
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
    const u = {
      ...unit(s, x, y, maxAllyHP(s, p.crop)),
      crop: p.crop,
      home: p.tile,
    };
    recordProduction(s, p.crop);
    if (wants(s, a.index)) s.held.push(u);
    else {
      dispatch(s, u);
      if (!s.best && s.tutorial === "intro" && !farmOnly) s.tutorial = "follow";
    }
    p.stage = "empty";
    if (!farmOnly && s.units.length && s.result === "idle" && !s.preparing)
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
function walk(u: Unit, x: number, y: number, speed: number) {
  const dist = Math.hypot(x - u.x, y - u.y);
  if (!dist) return;
  const ratio = Math.min(1, speed / dist);
  u.x += (x - u.x) * ratio;
  u.y += (y - u.y) * ratio;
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
function nearest(from: Unit, targets: Unit[]) {
  let closest: Unit | undefined;
  let distance = Infinity;
  for (const target of targets) {
    if (target.hp <= 0) continue;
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
  if (s.drops.some((item) => item.expires <= s.clock))
    s.drops = s.drops.filter((item) => item.expires > s.clock);
  transport(s);
  advanceLab(s);
  growVillage(s);
  for (const p of s.plots)
    if (p.stage === "wet" && --p.left === 0) p.stage = "ready";
  if (s.workers.length)
    work(s, rescue(s), (type, index) =>
      special(type)
        ? command(
            s,
            { type: "tend", tile: s.sites[index - s.plots.length].tile },
            farmOnly || awayWave !== undefined,
          )
        : command(s, { type, index }, farmOnly || awayWave !== undefined),
    );
  if (farmOnly) return;
  if (s.result === "lost") {
    if (s.restart > 0) s.restart--;
    const wave = recoveryWave(s);
    if (
      wave &&
      !s.restart &&
      (awayWave === undefined || wave === awayWave) &&
      s.units.length >= s.recovery.minimum &&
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
  const def = waveDefinition(s.wave);
  for (const u of [...s.units, ...s.enemies]) {
    if (u.cool) u.cool--;
    if (u.hit) u.hit--;
  }
  const present = (crop: Species) =>
    s.units.some((u) => u.crop === crop && u.x >= gate.x && u.hp > 0);
  const boost = present("forge") ? labRules.boost : 0;
  const tanks = s.units.filter(
    (u) => fighters[u.crop].role === "タンク" && u.x >= gate.x,
  );
  for (const u of s.units) {
    const stats = fighters[u.crop];
    if (u.x < gate.x || s.result !== "fight") {
      walk(u, gate.x, gate.y, stats.speed);
      continue;
    }
    if (stats.role === "回復" && !u.cool) {
      const ally = nearest(
        u,
        s.units.filter(
          (t) =>
            t.x >= gate.x &&
            t.hp < maxAllyHP(s, t.crop) &&
            Math.abs(t.x - u.x) <= stats.range,
        ),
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
    const front = Math.max(gate.x, ...tanks.map((t) => t.x));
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
        Math.max(
          1,
          Math.floor(
            (stats.damage + s.power + s.frontierLevel + boost) * elementFactor,
          ),
        ),
      );
      u.cool = stats.interval;
      if (!e.hp) {
        drop(s, e, null);
        recordKill(s, u.crop);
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
    const guard = nearest(
      e,
      tanks.filter((t) => Math.abs(e.x - t.x) <= foe.range),
    );
    const target =
      guard ??
      nearest(
        e,
        s.units.filter((u) => u.x >= gate.x),
      );
    const x = target?.x ?? gate.x;
    if (Math.abs(e.x - x) > foe.range) approach(e, x, foe.speed);
    else if (!e.cool) {
      if (target) {
        const damage = hit(
          target,
          Math.max(
            1,
            Math.floor(
              (def.damage - (present("mist") ? labRules.weak : 0)) *
                multiplier(def.element, affinity[target.crop]),
            ),
          ),
        );
        if (!target.hp) {
          drop(s, target, target.crop);
          s.fallen++;
        }
        show?.({
          kind: "damage",
          from: battlePoint(e),
          to: battlePoint(target),
          amount: damage,
          defeated: !target.hp,
        });
      } else {
        const before = s.gateHP;
        s.gateHP = Math.max(0, s.gateHP - def.damage);
        if (s.gateHP < before)
          show?.({
            kind: "damage",
            from: battlePoint(e),
            to: battlePoint(gate),
            amount: before - s.gateHP,
          });
      }
      e.cool = foe.interval;
    }
  }
  s.units = s.units.filter((u) => u.hp);
  while (s.units.length < active(s) && s.queue.length)
    s.units.push(s.queue.shift()!);
  if (!s.gateHP) {
    s.enemies = [];
    if (s.tutorial === "follow") s.tutorial = "manual";
    s.result = "lost";
    s.preparing = true;
    s.restart = recoveryWave(s) ? waveDelay : 0;
  } else if (!s.enemies.length) {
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
