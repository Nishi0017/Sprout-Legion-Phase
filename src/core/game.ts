import Decimal from "break_eternity.js";
import { plots, farm, slime, foe, waves, gate } from "../content/rules";
export type Tool = "plant" | "water" | "harvest";
type Action =
  | { type: Tool; index: number }
  | { type: "wave"; wave: number }
  | { type: "repeat" };
type Plot = { stage: "empty" | "seed" | "wet" | "ready"; left: number };
export type Unit = {
  id: number;
  x: number;
  y: number;
  hp: number;
  cool: number;
  hit: number;
};
export type State = {
  money: string;
  plots: Plot[];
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
};
export function initial(): State {
  return {
    money: String(farm.gold),
    plots: plots.map(() => ({ stage: "empty", left: 0 })),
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
  };
}
export function rescue(s: State) {
  return (
    new Decimal(s.money).lt(farm.price) &&
    !s.units.length &&
    !s.queue.length &&
    s.plots.every((p) => p.stage === "empty")
  );
}
function unit(s: State, x: number, y: number, hp: number): Unit {
  return { id: s.nextId++, x, y, hp, cool: 0, hit: 0 };
}
function begin(s: State, w: number) {
  s.wave = w;
  s.gateHP = gate.hp;
  s.result = "fight";
  s.restart = 0;
  const def = waves[w - 1];
  s.enemies = Array.from({ length: def.count }, (_, i) =>
    unit(s, foe.spawn + i * foe.spacing, gate.y, def.hp),
  );
}
export function command(s: State, a: Action): string {
  if (a.type === "repeat") {
    s.repeat = !s.repeat;
    if (!s.repeat) s.restart = 0;
    else if (s.result === "won") s.restart = 25;
    return "";
  }
  if (a.type === "wave") {
    if (
      !Number.isInteger(a.wave) ||
      a.wave < 1 ||
      a.wave > Math.min(waves.length, s.best + 1)
    )
      return "未解放のWaveです";
    if (s.result === "fight") return "戦闘終了までお待ちください";
    begin(s, a.wave);
    return "";
  }
  const p = s.plots[a.index];
  if (!p) return "畑を選んでください";
  if (a.type === "plant") {
    if (p.stage !== "empty") return "空いた畑を選んでください";
    const money = new Decimal(s.money);
    if (rescue(s)) {
      s.wave = 1;
      s.result = "idle";
      s.enemies = [];
      s.restart = 0;
      s.gateHP = gate.hp;
    } else if (money.lt(farm.price))
      return "資金不足です。育成・出撃を進めましょう";
    else s.money = money.sub(farm.price).toString();
    p.stage = "seed";
  } else if (a.type === "water") {
    if (p.stage !== "seed") return "種まき済みの畑に水をやりましょう";
    p.stage = "wet";
    p.left = farm.grow;
  } else if (a.type === "harvest") {
    if (p.stage !== "ready") return "葉の付いたスライムが収穫できます";
    const waiting = s.units.length >= farm.active;
    if (waiting && s.queue.length >= farm.queue)
      return "出撃・待機とも満員です。畑で収穫を待ちます";
    const [x, y] = plots[a.index];
    (waiting ? s.queue : s.units).push(unit(s, x, y, slime.hp));
    p.stage = "empty";
    if (s.result === "idle" || s.result === "lost") begin(s, s.wave);
  } else return "無効な操作です";
  return "";
}
function gain(s: State, n: number, message: string) {
  s.money = new Decimal(s.money).add(n).toString();
  s.notice = message + " ＋" + n + " G";
  s.noticeUntil = s.clock + 20;
}
function hit(u: Unit, damage: number) {
  u.hp = Math.max(0, u.hp - damage);
  u.hit = 3;
}
function walk(u: Unit, x: number, y: number, speed: number) {
  const dist = Math.hypot(x - u.x, y - u.y);
  if (!dist) return;
  const ratio = Math.min(1, speed / dist);
  u.x += (x - u.x) * ratio;
  u.y += (y - u.y) * ratio;
}
function nearest(from: Unit, targets: Unit[]) {
  return targets
    .filter((t) => t.hp > 0)
    .sort((a, b) => Math.abs(a.x - from.x) - Math.abs(b.x - from.x))[0];
}
export function tick(s: State) {
  s.clock++;
  for (const p of s.plots)
    if (p.stage === "wet" && --p.left === 0) p.stage = "ready";
  if (s.restart > 0 && --s.restart === 0 && s.repeat) begin(s, s.wave);
  const def = waves[s.wave - 1];
  for (const u of [...s.units, ...s.enemies]) {
    if (u.cool) u.cool--;
    if (u.hit) u.hit--;
  }
  for (const u of s.units) {
    if (u.x < gate.x || s.result !== "fight") {
      walk(u, gate.x, gate.y, slime.speed);
      continue;
    }
    const e = nearest(u, s.enemies);
    if (!e) continue;
    if (Math.abs(e.x - u.x) > slime.range) walk(u, e.x, gate.y, slime.speed);
    else if (!u.cool) {
      hit(e, slime.damage);
      u.cool = slime.interval;
      if (!e.hp) gain(s, def.bounty, "討伐");
    }
  }
  if (s.result !== "fight") return;
  s.enemies = s.enemies.filter((e) => e.hp);
  for (const e of s.enemies) {
    const target = nearest(
      e,
      s.units.filter((u) => u.x >= gate.x),
    );
    const x = target?.x ?? gate.x;
    if (Math.abs(e.x - x) > foe.range) walk(e, x, gate.y, foe.speed);
    else if (!e.cool) {
      if (target) hit(target, def.damage);
      else s.gateHP = Math.max(0, s.gateHP - def.damage);
      e.cool = foe.interval;
    }
  }
  s.units = s.units.filter((u) => u.hp);
  while (s.units.length < farm.active && s.queue.length)
    s.units.push(s.queue.shift()!);
  if (!s.gateHP) {
    s.enemies = [];
    s.result = "lost";
  } else if (!s.enemies.length) {
    s.result = "won";
    if (s.wave > s.best) {
      s.best = s.wave;
      gain(s, def.bonus, "初攻略");
    }
    if (s.repeat) s.restart = 25;
  }
}
