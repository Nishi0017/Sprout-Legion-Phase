import { ForegroundClock } from "../src/persistence/foregroundClock";
import { sortieCount } from "../src/core/recovery";
import { enemyKind } from "../src/content/enemies";
import { allyAttack, frontierCost } from "../src/core/frontier";
import { visibleAllies } from "../src/rendering/visibleAllies";
import { lifetimeTicks, newAlly } from "../src/core/allies";
import { labRules, research as eraResearch } from "../src/content/life";
import { it, expect } from "vitest";
import {
  initial,
  tick,
  command,
  rescue,
  stableWave,
  type State,
} from "../src/core/game";
import {
  farm,
  slime,
  gate,
  waves,
  fighters,
  maxWave,
  legacyEnemyHP,
  waveDefinition,
  previousWaveDefinition,
  maxWaveEnemies,
  type Species,
} from "../src/content/rules";
function run(s: State, n: number) {
  for (let i = 0; i < n; i++) tick(s);
}
function finishBattle(s: State, limit = 600) {
  for (let step = 0; step < limit && s.result === "fight"; step++) tick(s);
  expect(s.result).not.toBe("fight");
}
function grow(s: State, index = 0) {
  for (const type of ["plant", "water"] as const)
    expect(command(s, { type, index })).toBe("");
  run(s, farm.grow);
}
function harvest(s: State, index = 0) {
  return command(s, { type: "harvest", index });
}
it("種代を一度だけ引き、水やり後5秒で1体だけ収穫", () => {
  const s = initial();
  command(s, { type: "plant", index: 0 });
  command(s, { type: "plant", index: 0 });
  expect(s.money).toBe("49");
  run(s, 60);
  expect(s.plots[0].stage).toBe("seed");
  command(s, { type: "water", index: 0 });
  run(s, 49);
  expect(harvest(s)).toBeTruthy();
  run(s, 1);
  expect(harvest(s)).toBe("");
  expect(harvest(s)).toBeTruthy();
  expect(s.units).toHaveLength(1);
  expect(s.units[0].x).toBeLessThan(gate.x);
  run(s, 25);
  expect(s.units[0].x).toBeGreaterThanOrEqual(gate.x);
});
it("初攻略と討伐報酬の重複防止、周回とHP持越し", () => {
  const s = initial();
  command(s, { type: "sortieMode", mode: "single" });
  grow(s);
  harvest(s);
  finishBattle(s);
  expect([s.result, s.best, s.money]).toEqual(["won", 1, "74"]);
  const hp = s.units[0].hp;
  expect(hp).toBeLessThan(slime.hp);
  command(s, { type: "selectWave", wave: 1 });
  run(s, 100);
  expect(s.money).toBe("74");
  command(s, { type: "wave", wave: 1 });
  expect(s.units[0].hp).toBe(hp);
  finishBattle(s);
  expect([s.result, s.money]).toEqual(["lost", "79"]);
  grow(s);
  harvest(s);
  expect(s.result).toBe("lost");
  command(s, { type: "wave", wave: 1 });
  finishBattle(s);
  expect([s.result, s.money]).toEqual(["won", "93"]);
  expect(s.best).toBe(1);
});
it("敗北では最高記録・資金・畑を保持し攻略済みへ戻れる", () => {
  const s = initial();
  s.best = 1;
  command(s, { type: "plant", index: 1 });
  command(s, { type: "wave", wave: 2 });
  run(s, 300);
  expect([s.gateHP, s.result, s.best, s.money, s.plots[1].stage]).toEqual([
    0,
    "lost",
    1,
    "49",
    "seed",
  ]);
  expect(command(s, { type: "wave", wave: 1 })).toBe("");
  expect(s.gateHP).toBe(gate.hp);
});
it("資金が尽きたときの緊急種は同時に1つ、復帰可能", () => {
  const s = initial();
  s.money = "0";
  s.best = 2;
  s.wave = 3;
  s.result = "lost";
  expect(rescue(s)).toBe(true);
  grow(s);
  expect(command(s, { type: "plant", index: 1 })).toBeTruthy();
  expect(s.money).toBe("0");
  harvest(s);
  expect(rescue(s)).toBe(false);
  expect(command(s, { type: "wave", wave: 1 })).toBe("");
  finishBattle(s);
  expect([s.wave, s.money, s.best]).toEqual([2, "15", 2]);
});
it("旧上限を超えても全員が出撃し、寿命を迎えると魂や報酬を残さない", () => {
  const s = initial();
  expect(command(s, { type: "selectWave", wave: 1 })).toBe("");
  for (let i = 0; i < 60; i++) {
    s.plots[0].stage = "ready";
    expect(harvest(s)).toBe("");
  }
  expect(s.units).toHaveLength(60);
  const deadline = lifetimeTicks(s, "slime");
  run(s, deadline - 1);
  expect(s.units).toHaveLength(60);
  const saved = decode(encode(s, 0));
  expect(saved.state.units[0].expires).toBeGreaterThan(deadline);
  const after = resume(saved, deadline * 200).save.state;
  expect(after.units).toHaveLength(0);
  expect([after.fallen, after.drops.length, after.money]).toEqual([0, 0, "50"]);
});
it("種別の寿命を適用し、旧セーブの期限を保ったまま新しい仲間だけ研究で延命する", () => {
  const s = initial();
  command(s, { type: "selectWave", wave: 1 });
  s.money = "300";
  const thorn = newAlly(s, "thorn", gate.x, gate.y);
  const mash = newAlly(s, "mash", gate.x, gate.y);
  const veteran = { ...newAlly(s, "thorn", gate.x, gate.y), expires: 900 };
  s.units.push(thorn, mash, veteran);
  expect([thorn.expires, mash.expires]).toEqual([600, 1050]);
  const loaded = decode(encode(s, 0)).state;
  expect(loaded.units.map((unit) => unit.expires)).toEqual([600, 1050, 900]);

  expect(command(loaded, { type: "upgrade", key: "longevity" })).toBe("");
  expect(newAlly(loaded, "thorn", gate.x, gate.y).expires).toBe(750);
  expect(loaded.units.map((unit) => unit.expires)).toEqual([600, 1050, 900]);
  const after = resume(decode(encode(loaded, 0)), 240000).save.state;
  expect(after.units.map((unit) => unit.id)).toEqual([mash.id, veteran.id]);
  const later = resume(decode(encode(after, 240000)), 360000).save.state;
  expect(later.units.map((unit) => unit.id)).toEqual([mash.id]);
});
it("Waveの飛び級・戦闘中の切替禁止、全3戦勝利と自動周回", () => {
  const s = initial();
  expect(command(s, { type: "wave", wave: 2 })).toBeTruthy();
  for (let i = 0; i < 4; i++) grow(s, i);
  for (let i = 0; i < 4; i++) harvest(s, i);
  expect(command(s, { type: "wave", wave: 1 })).toBeTruthy();
  s.sortieMode = "advance";
  for (let wave = 1; wave <= 3; wave++) {
    expect(s.wave).toBe(wave);
    finishBattle(s);
    expect(s.best).toBe(wave);
    if (wave < 3) run(s, 30);
  }
  s.sortieMode = "repeat";
  run(s, 30);
  expect([s.result, s.wave]).toEqual(["fight", 3]);
});
it("JSON復元後の進行が一致する", () => {
  const s = initial();
  grow(s);
  harvest(s);
  run(s, 52);
  const copy = JSON.parse(JSON.stringify(s));
  run(s, 80);
  run(copy, 80);
  expect(copy).toEqual(s);
});

import { hireCost, duration, path } from "../src/core/workers";
import { crops, housing, obstacles } from "../src/content/rules";
function withHouse(s = initial()) {
  s.sites.unshift({ tile: 33, kind: "house", level: 1 });
  s.blocked.unshift(33);
  return s;
}
function staffed() {
  const s = withHouse();
  s.money = "150";
  for (const job of ["plant", "water", "harvest"] as const)
    expect(command(s, { type: "hire", job })).toBe("");
  return s;
}
it("住宅上限・価格上昇・解雇時の予約解除と返金なし", () => {
  const s = staffed();
  expect(s.money).toBe("20");
  expect(hireCost(s, "plant")).toBe(48);
  expect(command(s, { type: "hire", job: "plant" })).toContain("満員");
  tick(s);
  expect(s.workers[0].target).toBe(0);
  command(s, { type: "fire", id: s.workers[0].id });
  run(s, 80);
  expect(s.money).toBe("20");
  expect(hireCost(s, "plant")).toBe(40);
  expect(command(s, { type: "hire", job: "plant" })).toBeTruthy();
  expect(s.workers.length).toBe(2);
});
it("道路優先、到達不能時に予約しない、進路遮断で解放", () => {
  const s = staffed();
  expect(path(housing.door, 0, obstacles)).toEqual([42, 34, 26]);
  expect(duration(42)).toBeLessThan(duration(41));
  tick(s);
  s.blocked.push(42, 40, 49);
  run(s, 30);
  expect(s.workers[0].target).toBeNull();
  expect(s.workers[0].blocked).toBe("到達不能");
  expect(s.money).toBe("20");
});
it("同職種は別の畑を予約し、手動種まきと収穫に二重処理なし", () => {
  const s = withHouse();
  s.money = "100";
  for (let i = 0; i < 2; i++) command(s, { type: "hire", job: "plant" });
  tick(s);
  expect(s.workers.map((w) => w.target)).toEqual([0, 1]);
  command(s, { type: "plant", index: 0 });
  expect(s.workers[0].target).toBeNull();
  run(s, 150);
  expect(s.money).toBe("8");
  const b = staffed();
  b.plots[0].stage = "ready";
  run(b, 11);
  expect(b.workers[2].work).toBeGreaterThan(0);
  harvest(b);
  run(b, 15);
  expect(b.units.length).toBe(1);
});
it("作業中に資金を使い切っても負値にならない", () => {
  const s = staffed();
  s.money = "1";
  run(s, 11);
  command(s, { type: "plant", index: 2 });
  run(s, 15);
  expect(s.money).toBe("0");
  expect(s.plots[0].stage).toBe("empty");
  expect(s.workers[0].blocked).toBe("種代不足");
});
it("研究と矩形指定は次の種から反映、成長中の種類は維持", () => {
  const s = initial();
  const plan = { type: "plan", from: 3, to: 0, crop: "mash" } as const;
  expect(command(s, plan)).toBeTruthy();
  expect(command(s, { type: "research", crop: "mash" })).toBeTruthy();
  s.money = "100";
  s.stats.produced.slime = 3;
  s.souls.slime = 1;
  expect(command(s, { type: "research", crop: "mash" })).toBe("");
  expect(command(s, { type: "research", crop: "mash" })).toBeTruthy();
  command(s, plan);
  expect(s.plots.every((p) => p.plan === "mash")).toBe(true);
  command(s, { type: "plant", index: 0 });
  command(s, { type: "water", index: 0 });
  command(s, { ...plan, crop: "slime", from: 0 });
  expect(s.plots[1].plan).toBe("mash");
  expect(s.money).toBe("37");
  run(s, 119);
  expect(harvest(s)).toBeTruthy();
  tick(s);
  harvest(s);
  expect(s.units[0].hp).toBe(crops.mash.hp);
});
it("ソーンは後衛から攻撃し、接敵したマッシュが攻撃を受ける", () => {
  const s = initial();
  s.money = "200";
  Object.assign(s.stats, { produced: { slime: 3 }, enemyKills: { sprig: 6 } });
  s.souls.slime = 2;
  for (const [i, crop] of (["thorn", "mash"] as const).entries()) {
    expect(command(s, { type: "research", crop })).toBe("");
    command(s, { type: "plan", crop, from: i, to: i });
    grow(s, i);
    run(s, 160);
  }
  harvest(s);
  harvest(s, 1);
  run(s, 32);
  expect(s.units[0].x).toBeLessThan(s.units[1].x);
  expect(s.units[0].cool).toBeGreaterThan(0);
  run(s, 45);
  expect(s.units[0].hp).toBe(crops.thorn.hp);
  expect(s.units[1].hp).toBeLessThan(crops.mash.hp);
});
it("30分の自動栽培・出撃・Wave周回", () => {
  const s = staffed();
  s.sortieMode = "repeat";
  s.preparing = true;
  s.restart = 1;
  let costs = 0;
  for (let m = 1; m <= 30; m++) {
    command(s, { type: "sell" });
    let spent = 0;
    const start = Number(s.money);
    for (let i = 0; i < 600; i++) {
      const stages = s.plots.map((p) => p.stage);
      tick(s);
      spent += s.plots.filter(
        (p, i) => stages[i] === "empty" && p.stage === "seed",
      ).length;
      if (Number(s.money) < 0 || s.units.some((u) => u.expires! <= s.clock))
        throw Error("経済・容量違反");
    }
    costs += spent;
    if (m % 10 === 0) console.log(m, s.money, s.units.length, costs, spent);
    expect(Number(s.money)).toBeGreaterThan(start);
  }
  expect(s.best).toBe(1);
  expect(costs).toBeGreaterThan(100);
});
it("収穫係も多数が出撃中のまま補充を続ける", () => {
  const s = staffed();
  s.preparing = true;
  s.plots[0].stage = "ready";
  run(s, 11);
  expect(s.workers[2].work).toBeGreaterThan(0);
  for (let i = 0; i < 40; i++) {
    s.plots[1].stage = "ready";
    expect(harvest(s, 1)).toBe("");
  }
  run(s, housing.workTicks);
  expect(s.plots[0].stage).not.toBe("ready");
  expect(s.units.length).toBeGreaterThan(40);
});
it("緊急種は高価な指定を変更せずスライムを1体だけ生産する", () => {
  const s = staffed();
  s.money = "80";
  s.stats.enemyKills.sprig = 6;
  s.souls.slime = 1;
  expect(command(s, { type: "research", crop: "thorn" })).toBe("");
  command(s, { type: "plan", from: 0, to: 3, crop: "thorn" });
  run(s, 120);
  expect(s.units.map((u) => u.crop)).toEqual(["slime"]);
  expect(s.plots.every((p) => p.plan === "thorn")).toBe(true);
});

import { beds, buildCost, stockLimit } from "../src/core/estate";
import { multiplier } from "../src/content/rules";
it("畑の取り置きは出撃と排他で、満員時は収穫を保留", () => {
  const s = initial();
  const target = {
    type: "reserve",
    crop: "slime",
    index: 0,
    count: 5,
  } as const;
  command(s, target);
  for (let i = 0; i < 5; i++) {
    grow(s);
    harvest(s);
  }
  expect(s.held.length).toBe(5);
  expect(s.units).toHaveLength(0);
  command(s, { ...target, index: 1, count: 1 });
  grow(s, 1);
  expect(harvest(s, 1)).toBeTruthy();
  expect(s.plots[1].stage).toBe("ready");
  command(s, { ...target, count: 2 });
  expect(s.held).toHaveLength(2);
  expect(s.units).toHaveLength(3);
  expect(new Set([...s.units, ...s.held].map((u) => u.id)).size).toBe(5);
  expect(command(s, { type: "remove", tile: 14 })).toBeTruthy();
});
it("土地購入、道路と畑の強化、移動・撤去・雇用上限", () => {
  const s = staffed();
  s.money = "3000";
  expect(command(s, { type: "build", kind: "bed", tile: 65 })).toBeTruthy();
  command(s, { type: "land" });
  expect(s.money).toBe("2500");
  expect(command(s, { type: "build", kind: "bed", tile: 65 })).toBe("");
  command(s, { type: "level", tile: 65 });
  tick(s);
  expect(command(s, { type: "move", tile: 65, to: 70 })).toBe("");
  expect(s.workers.every((w) => w.target === null)).toBe(true);
  command(s, { type: "plant", index: 4 });
  command(s, { type: "water", index: 4 });
  expect(s.plots[4].left).toBe(25);
  expect(command(s, { type: "remove", tile: 70 })).toBeTruthy();
  command(s, { type: "level", tile: 42 });
  expect(duration(42, s)).toBe(2);
  command(s, { type: "build", kind: "house", tile: 90 });
  expect(beds(s)).toBe(6);
  command(s, { type: "hire", job: "water" });
  expect(command(s, { type: "remove", tile: 90 })).toBeTruthy();
  command(s, { type: "fire", id: s.workers[3].id });
  expect(command(s, { type: "remove", tile: 90 })).toBe("");
});
import { placementError } from "../src/core/estate";

it("配置予定は資金や建物を変更せず、実行と同じ条件で検証する", () => {
  const s = withHouse();
  const before = structuredClone(s);
  const road = { type: "build", kind: "road", tile: 0 } as const;
  const house = { type: "build", kind: "house", tile: 0 } as const;
  expect(placementError(s, road)).toBe("");
  expect(placementError(s, house)).toContain("資金");
  expect(s).toEqual(before);
  expect(command(s, road)).toBe("");
  const move = { type: "move", tile: 0, to: 1 } as const;
  const moving = structuredClone(s);
  expect(placementError(s, move)).toBe("");
  expect(s).toEqual(moving);
  expect(command(s, move)).toBe("");
  expect(placementError(s, road)).toBe("");
});

it("通路を閉じる建設は取引全体を取り消す", () => {
  const s = initial();
  s.money = "500";
  command(s, { type: "build", kind: "bed", tile: 1 });
  const before = structuredClone(s);
  const blocked = { type: "build", kind: "bed", tile: 8 } as const;
  expect(placementError(s, blocked)).toContain("通路");
  expect(command(s, blocked)).toContain("通路");
  expect(s).toEqual(before);
});
import { groundMaterials } from "../src/core/drops";

function putDrop(s: State, x = 10, soul: "slime" | null = null) {
  const id = s.nextId++;
  s.drops.push({
    id,
    x,
    y: gate.y,
    soul,
    expires: s.clock + economy.dropTicks,
  });
  return id;
}
const pick = (s: State, id: number) => command(s, { type: "collectDrop", id });

it("他素材が満杯でも敵素材は手動・台車で受け入れ、重複回収しない", () => {
  const s = withHouse();
  s.feed = 60;
  s.stock = stockLimit(s);
  const material = putDrop(s, 13);
  const soul = putDrop(s, 14, "slime");
  putDrop(s, 9);
  expect(command(s, { type: "hireCollector" })).toBe("");
  run(s, 2);
  expect(s.cart.field?.x).toBeGreaterThan(7);
  expect(pick(s, material)).toBe("");
  expect(pick(s, soul)).toBe("");
  run(s, 350);
  expect([s.stock, s.souls.slime, s.drops.length]).toEqual([
    stockLimit(s) + 2,
    1,
    0,
  ]);
  expect(pick(s, material)).toBeTruthy();
});

it("倉庫と戦場が満杯でも討伐と周回を続け、余剰素材だけを失う", () => {
  const s = initial();
  for (let i = 0; i < economy.buffer; i++) putDrop(s);
  s.stock = stockLimit(s);
  s.best = 1;
  s.sortieMode = "repeat";
  s.units.push(newAlly(s, "mash", gate.x, gate.y));
  expect(command(s, { type: "wave", wave: 1 })).toBe("");
  for (const e of s.enemies) Object.assign(e, { x: gate.x, hp: 1, cool: 30 });
  finishBattle(s);
  expect(s.money).toBe("65");
  expect(s.stats.income.bonus).toBe("0");
  expect(s.discardedMaterials).toBe(3);
  expect(groundMaterials(s)).toBe(economy.buffer);
  const restored = decode(encode(s, 0)).state;
  run(restored, 30);
  expect(restored.result).toBe("fight");
  run(restored, economy.dropTicks);
  expect(restored.discardedMaterials).toBeGreaterThanOrEqual(33);
});

it("戦闘死亡で魂を自動回収し、素材だけを保存後に一度だけ手動回収できる", () => {
  const s = initial();
  grow(s);
  harvest(s);
  s.units[0].hp = 1;
  s.units[0].x = 14;
  s.units[0].y = 4;
  s.enemies[0].hp = 1;
  s.enemies[1].x = 14;
  tick(s);
  expect(s.drops.map((d) => [d.soul, d.x, d.y])).toEqual([[null, 14, 4]]);
  expect(s.souls.slime).toBe(1);
  const copy = decode(encode(s, 0)).state;
  const [material] = copy.drops;
  expect(pick(copy, material.id)).toBe("");
  expect(pick(copy, material.id)).toBeTruthy();
  expect([copy.stock, copy.souls.slime, copy.money]).toEqual([1, 1, "54"]);
});

it("旧セーブの戦場素材を回収可能なドロップに移行する", () => {
  const s = initial();
  const old = JSON.parse(encode(s, 0));
  delete old.state.drops;
  delete old.state.cart.field;
  old.state.loot = 3;
  const copy = decode(JSON.stringify(old)).state;
  expect(groundMaterials(copy)).toBe(3);
  expect(copy.stock).toBe(0);
  expect(decode(encode(copy, 0)).state.drops).toEqual(copy.drops);
});

it("属性、研究上限、寿命研究と2編成でのWave10攻略", () => {
  expect(multiplier("草", "火")).toBe(0.75);
  expect(multiplier("草", "水")).toBe(1.5);
  for (const crop of ["slime", "thorn"] as const) {
    const s = initial();
    s.money = "5000";
    command(s, { type: "upgrade", key: "longevity" });
    expect(lifetimeTicks(s, "slime")).toBe(900);
    for (let i = 0; i < 3; i++) command(s, { type: "upgrade", key: "power" });
    expect(command(s, { type: "upgrade", key: "power" })).toBeTruthy();
    if (crop === "thorn") {
      s.stats.enemyKills.sprig = 6;
      s.souls.slime = 1;
      expect(command(s, { type: "research", crop })).toBe("");
    }
    for (let i = 0; i < 16; i++) {
      s.plots[0].stage = "ready";
      s.plots[0].crop = crop;
      harvest(s);
    }
    for (let wave = 1; wave <= 10; wave++) {
      while (s.units.length < 16) {
        s.plots[0].stage = "ready";
        s.plots[0].crop = crop;
        expect(harvest(s)).toBe("");
      }
      if (wave > 1) expect(command(s, { type: "wave", wave })).toBe("");
      finishBattle(s);
      expect(s.best).toBe(wave);
      for (const item of [...s.drops]) pick(s, item.id);
      command(s, { type: "sell" });
    }
  }
});

import { encode, decode, saveVersion } from "../src/persistence/save";
import { resume, elapsed } from "../src/persistence/away";
it("保存復元、旧版移行、破損や重複IDを拒否", () => {
  const s = staffed();
  run(s, 120);
  const raw = encode(s, 12000);
  const copy = decode(raw);
  expect(copy.state).toEqual(s);
  run(copy.state, 150);
  run(s, 150);
  expect(copy.state).toEqual(s);
  expect(
    decode(raw.replace(`"version":${saveVersion}`, '"version":0')).version,
  ).toBe(saveVersion);
  for (const invalid of [
    "broken",
    raw.replace(`"version":${saveVersion}`, `"version":${saveVersion + 1}`),
    raw.replace('"stock":0', '"stock":-1'),
  ])
    expect(() => decode(invalid)).toThrow();
  s.workers[1].id = s.workers[0].id;
  expect(() => decode(encode(s, 12))).toThrow();
});
it("24時間上限・逆行・同一期間の二重処理防止", () => {
  const save = decode(encode(initial(), 10000));
  expect(elapsed(10000, 11000)).toBe(5);
  expect(resume(save, 0).steps).toBe(0);
  expect(save.savedAt).toBe(10000);
  const now = 10000 + 2 * 86400000;
  expect(resume(save, now).steps).toBe(432000);
  expect(resume(save, now).steps).toBe(0);
  expect(save.state.clock).toBe(432000);
});
it("未攻略時の農場のみ進行、手動の種に水をやらない", () => {
  const s = initial();
  command(s, { type: "plant", index: 0 });
  command(s, { type: "wave", wave: 1 });
  const result = resume(decode(encode(s, 0)), 300000);
  expect(result.save.state.plots[0].stage).toBe("seed");
  expect(result.save.state.enemies).toEqual(s.enemies);
  expect(result.save.state.best).toBe(0);
  const farm = resume(decode(encode(staffed(), 0)), 120000).save.state;
  expect(farm.best).toBe(0);
  expect(farm.enemies).toHaveLength(0);
  expect(farm.units.length).toBeGreaterThan(0);
});
it("未攻略戦を一時停止し、既攻略の報酬・損失を一度だけ反映", () => {
  const s = initial();
  grow(s);
  harvest(s);
  finishBattle(s);
  for (const item of [...s.drops]) pick(s, item.id);
  withHouse(s);
  s.collector = true;
  expect(command(s, { type: "away", wave: 2 })).toBeTruthy();
  command(s, { type: "wave", wave: 2 });
  const result = resume(decode(encode(s, 0)), 180000);
  expect(result.switched).toBe(true);
  expect(result.save.state.enemies).toEqual(s.enemies);
  expect(result.save.state.best).toBe(1);
  expect(result.gold).toBeGreaterThanOrEqual(result.materials * 5);
  expect(result.losses).toBe(1);
  expect(resume(result.save, 180000).gold).toBe(0);
});
it("敵素材を上限なしで回収しながら農作業・戦闘を同時進行し、長期離席後も復元可能", () => {
  const s = staffed();
  s.collector = true;
  s.best = 1;
  s.sortieMode = "repeat";
  const result = resume(decode(encode(s, 0)), 86400000);
  const restored = decode(encode(result.save.state, 86400000)).state;
  expect(result.materials).toBeGreaterThan(30);
  expect(restored.stock + restored.cart.load).toBe(result.materials);
  expect(result.gold).toBeGreaterThan(0);
  expect(restored.best).toBe(1);
  expect(restored.units.every((u) => u.expires! > restored.clock)).toBe(true);
}, 30000);

it("初期資金で手動栽培から雇用・拡張・ボス・保存・再開まで到達", () => {
  const s = initial();
  for (let index = 0; index < 4; index++) {
    command(s, { type: "plant", index });
    command(s, { type: "water", index });
  }
  run(s, 50);
  for (let i = 0; i < 4; i++) harvest(s, i);
  s.sortieMode = "repeat";
  for (let i = 0; i < 25 && BigInt(s.money) < 160n; i++) {
    grow(s, i % 4);
    harvest(s, i % 4);
    for (const item of [...s.drops]) pick(s, item.id);
    command(s, { type: "sell" });
  }
  expect(command(s, { type: "build", kind: "house", tile: 33 })).toBe("");
  for (const job of ["plant", "water", "harvest"] as const)
    expect(command(s, { type: "hire", job })).toBe("");
  for (let i = 0; i < 80 && BigInt(s.money) < 4950n; i++) {
    run(s, 600);
    command(s, { type: "sell" });
  }
  expect(command(s, { type: "land" })).toBe("");
  for (const key of ["longevity", "power", "power", "power"] as const)
    expect(command(s, { type: "upgrade", key })).toBe("");
  if (s.result === "fight") finishBattle(s);
  s.sortieMode = "repeat";
  command(s, { type: "sell" });
  for (const item of [...s.drops]) pick(s, item.id);
  command(s, { type: "sell" });
  for (let wave = 2; wave <= 10; wave++) {
    expect(command(s, { type: "wave", wave })).toBe("");
    finishBattle(s);
    expect(s.best).toBe(wave);
    for (const item of [...s.drops]) pick(s, item.id);
    command(s, { type: "sell" });
  }
  command(s, { type: "away", wave: 1 });
  const replay = resume(decode(encode(s, 1000)), 61000);
  expect(replay.gold).toBeGreaterThan(0);
  expect(replay.save.state.best).toBe(10);
  expect(decode(encode(replay.save.state, 61000)).state.lots).toBe(2);
});

import { specialists, type Method } from "../src/content/rules";
function villageGame(method: Method) {
  const s = withHouse();
  s.money = "1500";
  s.best = 3;
  Object.assign(s.stats, {
    produced: { slime: 12, mash: 2 },
    enemyKills: { sprig: 10 },
  });
  s.souls.slime = method === "ranch" ? 1 : 2;
  if (method === "ranch") s.souls.mash = 1;
  expect(command(s, { type: "research", crop: "mash" })).toBe("");
  expect(command(s, { type: "advance" })).toBe("");
  expect(command(s, { type: "study", method })).toBe("");
  expect(command(s, { type: "build", kind: method, tile: 18 })).toBe("");
  return s;
}
it("種別の魂と資金を揃えると一度だけ強化を解放し、残高を引き継ぐ", () => {
  const s = initial();
  s.skills.push("farmTools");
  s.stats.produced.slime = 16;
  s.stats.produced.thorn = 8;
  s.unlocked.push("thorn");
  s.money = "500";
  s.souls.mash = 10;
  const guard = { type: "unlockSkill", id: "slimeGuard" } as const;
  expect(command(s, guard)).toContain("スライムの魂");
  expect(s.money).toBe("500");
  expect(s.souls.mash).toBe(10);
  s.souls.slime = 4;
  s.money = "109";
  expect(command(s, guard)).toContain("研究資金");
  expect(s.souls.slime).toBe(4);
  s.money = "500";
  expect(command(s, guard)).toBe("");
  expect(command(s, guard)).toContain("解放済み");
  const volley = { type: "unlockSkill", id: "thornVolley" } as const;
  expect(command(s, volley)).toContain("ソーンの魂");
  s.souls.thorn = 3;
  expect(command(s, volley)).toBe("");
  const saved = decode(encode(s, 0)).state;
  expect(saved.skills).toEqual(["farmTools", "slimeGuard", "thornVolley"]);
  expect([
    saved.money,
    saved.souls.slime,
    saved.souls.thorn,
    saved.souls.mash,
  ]).toEqual(["240", 1, 0, 10]);
});

const tendSite = (s: State) => command(s, { type: "tend", tile: 18 });
it("Waveを進めなくても実績で里を解放し、前提と資金を検証する", () => {
  const s = initial();
  s.money = "500";
  expect(command(s, { type: "unlockSkill", id: "village" })).toContain(
    "スライム",
  );
  for (const method of specialists)
    expect(command(s, { type: "build", kind: method, tile: 18 })).toBeTruthy();
  s.stats.produced.slime = 6;
  expect(command(s, { type: "unlockSkill", id: "village" })).toContain(
    "芽ゴブリン",
  );
  s.stats.enemyKills.sprig = 6;
  expect(command(s, { type: "unlockSkill", id: "village" })).toBe("");
  expect(s.best).toBe(0);
  expect(command(s, { type: "unlockSkill", id: "ranch" })).toContain(
    "マッシュ",
  );
  s.souls.slime = 1;
  expect(command(s, { type: "unlockSkill", id: "mash" })).toBe("");
  s.stats.produced.mash = 2;
  s.souls.mash = 1;
  expect(command(s, { type: "unlockSkill", id: "ranch" })).toBe("");
  expect(command(s, { type: "unlockSkill", id: "ranch" })).toContain(
    "解放済み",
  );
  expect(s.money).toBe("360");
  expect(decode(encode(s, 0)).state.advanced).toBe(true);
});
it("牧畜の親は取り置きから移動し、子のみ出撃、育成中の撤去拒否と返却", () => {
  const s = villageGame("ranch");
  expect(tendSite(s)).toBe("");
  command(s, { type: "plan", crop: "mash", from: 0, to: 0 });
  grow(s);
  run(s, 70);
  harvest(s);
  const parent = s.units[0].id;
  expect(s.units[0].ranch).toBe(18);
  run(s, 35);
  expect(s.units).toHaveLength(0);
  expect(tendSite(s)).toBe("餌が足りません");
  s.feed = 4;
  expect(tendSite(s)).toBe("");
  expect(command(s, { type: "remove", tile: 18 })).toBeTruthy();
  expect(command(s, { type: "move", tile: 18, to: 17 })).toBe("");
  const copy = decode(encode(s, 0)).state;
  run(copy, 120);
  command(copy, { type: "tend", tile: 17 });
  expect(copy.units.map((u) => u.crop)).toEqual(["boar"]);
  expect(command(copy, { type: "retire", tile: 17 })).toBe("");
  expect(copy.units.at(-1)?.id).toBe(parent);
  expect(copy.feed).toBe(3);
});
it("池の稚体・餌は一度だけ消費し、供給後は養殖員が再開", () => {
  const s = villageGame("pond");
  command(s, { type: "hire", job: "pond" });
  const money = Number(s.money);
  run(s, 80);
  expect(s.workers[0].blocked).toContain("餌不足");
  expect(Number(s.money)).toBe(money - 4);
  s.stock = 4;
  run(s, 30);
  expect(s.stock).toBe(4);
  expect(s.feed).toBe(0);
  facility(s, "feed", 19);
  for (let i = 0; i < 242 && s.units.length < 2; i++) tick(s);
  expect(s.units.map((u) => u.crop)).toEqual(["turtle", "turtle"]);
  expect(s.feed).toBe(2);
  expect(s.stats.produced.turtle).toBe(2);
  expect(s.stats.expense.seed).toBe("4");
});
it("釣りは中断・再開で抽選が変化せず、希少種・通常種を再現", () => {
  const s = villageGame("pier");
  expect(tendSite(s)).toBe("釣り具が足りません");
  s.gear = 40;
  tendSite(s);
  run(s, 30);
  const copy = decode(encode(s, 0)).state;
  function catchList(state: State) {
    const list = [];
    for (let i = 0; i < 40; i++) {
      run(state, 90);
      list.push(state.sites.at(-1)!.batch!.ready[0]);
      state.sites.at(-1)!.batch!.ready = [];
      if (i < 39) tendSite(state);
    }
    return list;
  }
  const result = catchList(s);
  expect(result).toEqual(catchList(copy));
  expect(new Set(result)).toEqual(new Set(["fin", "koi"]));
  expect(s.gear).toBe(0);
});
it("釣り人の予約と手動操作は競合せず離席中も釣具上限を守る", () => {
  const s = villageGame("pier");
  facility(s, "gear", 19);
  s.stock = 3;
  run(s, 31);
  expect(s.gear).toBe(3);
  command(s, { type: "hire", job: "pier" });
  tick(s);
  expect(s.workers[0].target).not.toBeNull();
  tendSite(s);
  expect(s.workers[0].target).toBeNull();
  expect(s.gear).toBe(2);
  command(s, { type: "away", wave: 0 });
  const after = resume(decode(encode(s, 0)), 120000).save.state;
  expect(after.units).toHaveLength(3);
  expect(after.gear).toBe(0);
  expect(after.workers[0].blocked).toContain("釣具不足");
});
it("Phase 4の形式から畑・資金・取り置きを維持して移行", () => {
  const s = initial();
  command(s, { type: "reserve", crop: "slime", index: 0, count: 1 });
  grow(s);
  harvest(s);
  const { advanced, studies, feed, gear, seed, ...old } = s;
  const raw = JSON.stringify({
    version: 1,
    savedAt: 123,
    state: { ...old, souls: { slime: 2, mash: 1, thorn: 0 } },
  });
  const loaded = decode(raw);
  expect(loaded.version).toBe(saveVersion);
  expect(loaded.state.held).toHaveLength(0);
  expect(loaded.state.units).toEqual(s.held);
  expect(loaded.state.money).toBe("49");
  expect(loaded.state.souls.boar).toBe(0);
  expect(loaded.state.souls.slime).toBe(2);
});

import { recipeInputs, type LabAction } from "../src/core/life";
import { missingAmount } from "../src/core/requirements";
import { economy } from "../src/content/rules";
function labGame() {
  const s = initial();
  s.money = "500";
  s.best = 3;
  s.unlocked.push("mash");
  s.advanced = true;
  s.stock = 20;
  return s;
}
const task = (s: State, task: LabAction["task"]) =>
  command(s, { type: "lab", task });
it("v2から移行し、研究員の二重雇用を拒否、離席中の研究で順次解放", () => {
  const raw = JSON.parse(encode(labGame(), 0));
  raw.version = 2;
  delete raw.state.lab;
  delete raw.state.souls.fairy;
  const save = decode(JSON.stringify(raw));
  const s = save.state;
  expect(s.souls.fairy).toBe(0);
  expect(task(s, "auto")).toBeTruthy();
  expect(task(s, "hire")).toBe("");
  expect(task(s, "hire")).toBeTruthy();
  expect(s.money).toBe("380");
  expect(task(s, "study")).toBeTruthy();
  const totalResearch = eraResearch.reduce((sum, cost) => sum + cost, 0);
  resume(save, totalResearch * labRules.period * 500);
  expect(s.lab.points).toBe(totalResearch);
  for (let i = 0; i < 3; i++) expect(task(s, "study")).toBe("");
  expect(s.lab.points).toBe(0);
  expect(task(s, "study")).toBeTruthy();
});
import { factoryRecipes, type FactoryRecipe } from "../src/content/factories";
function facility(s: State, recipe: FactoryRecipe, tile: number) {
  expect(
    command(s, { type: "build", tile, kind: factoryRecipes[recipe].kind }),
  ).toBe("");
  expect(command(s, { type: "factoryRecipe", tile, recipe })).toBe("");
}
const produceAt = (s: State, tile: number) =>
  command(s, { type: "produceFactory", tile });
it("魂と素材だけで召喚し、保存を挟んでも二重消費・出撃がない", () => {
  const s = labGame();
  Object.assign(s.lab, { scientist: true, era: 1 });
  facility(s, "fairy", 18);
  s.souls.slime = 1;
  expect(produceAt(s, 18)).toBeTruthy();
  expect(s.stock).toBe(20);
  s.souls.slime++;
  expect(produceAt(s, 18)).toBe("");
  expect(produceAt(s, 18)).toBeTruthy();
  expect([s.stock, s.souls.slime]).toEqual([18, 0]);
  run(s, 25);
  const copy = decode(encode(s, 0)).state;
  expect(copy.units).toHaveLength(0);
  run(copy, 30);
  expect(copy.units.map((u) => u.crop)).toEqual(["fairy"]);
  expect(copy.result).toBe("idle");
  expect(command(copy, { type: "wave", wave: copy.wave })).toBe("");
  expect(copy.stats.produced).toEqual({ fairy: 1 });
  expect(copy.souls.fairy).toBe(0);
});
it("加工・培養・上位召喚の収支と自動売却の残量", () => {
  const s = labGame();
  s.money = "1000";
  Object.assign(s.lab, { scientist: true, era: 3 });
  facility(s, "fluid", 18);
  facility(s, "mist", 19);
  facility(s, "queen", 20);
  s.souls.slime = 6;
  expect(produceAt(s, 19)).toBeTruthy();
  for (let i = 0; i < 2; i++) {
    expect(produceAt(s, 18)).toBe("");
    run(s, 50);
  }
  expect(command(s, { type: "factoryRecipe", tile: 18, recipe: "parts" })).toBe(
    "",
  );
  expect(produceAt(s, 18)).toBe("");
  expect(produceAt(s, 19)).toBe("");
  run(s, 60);
  expect(produceAt(s, 20)).toBe("");
  expect([s.stock, s.souls.slime, s.lab.parts, s.lab.fluid]).toEqual([
    7, 1, 0, 0,
  ]);
  s.stock = 25;
  const gold = Number(s.money);
  task(s, "auto");
  run(s, 2);
  expect(s.stock).toBe(10);
  expect(Number(s.money)).toBe(gold + 15 * economy.sale);
});
it("精霊は最大HPまで回復、支援と弱体は重複しない", () => {
  const s = labGame();
  grow(s);
  harvest(s);
  const u = s.units[0];
  u.x = gate.x;
  u.hp = slime.hp - 2;
  expect(command(s, { type: "wave", wave: s.wave })).toBe("");
  const e = s.enemies[0];
  e.x = gate.x;
  e.hp = 100;
  for (const crop of ["fairy", "forge", "forge", "mist", "mist"] as const)
    s.units.push({
      ...u,
      id: s.nextId++,
      crop,
      hp: 12,
      cool: crop === "fairy" ? 0 : 10,
    });
  s.wave = 3;
  tick(s);
  expect(e.hp).toBe(95);
  expect(u.hp).toBe(slime.hp - 2);
});

it("旧生産中の製造品と消費済み原価を移行し、完成後に一度だけ出撃する", () => {
  const s = labGame();
  Object.assign(s.lab, {
    scientist: true,
    era: 2,
    product: "forge",
    left: 80,
    productCost: { stock: 2, parts: 2 },
  });
  s.stock = 14;
  const old = JSON.parse(encode(s, 0));
  old.version = 13;
  const pending = decode(JSON.stringify(old));
  expect(pending.state.lab.left).toBe(80);
  const after = resume(pending, 16000).save.state;
  expect(after.lab.left).toBe(0);
  const ready = decode(encode(after, 16000)).state;
  ready.units = Array.from({ length: 50 }, () => newAlly(ready, "slime", 3, 3));
  expect(task(ready, "collect")).toBe("");
  expect(ready.units.at(-1)).toMatchObject({
    crop: "forge",
    cost: { stock: 24, parts: 24 },
    expires: ready.clock + lifetimeTicks(ready, "forge"),
  });
  expect(ready.units).toHaveLength(51);
  expect(task(ready, "collect")).toBeTruthy();
  expect(ready.stock).toBe(14);
  expect(command(ready, { type: "lab", task: "forge" } as never)).toContain(
    "独立施設",
  );
});
import { guidance } from "../src/core/tutorial";
it("旧v3はガイドなしで復元し、ガイド中も機能を制限しない", () => {
  const s = initial();
  const old = JSON.parse(encode(s, 0));
  old.version = 3;
  delete old.state.tutorial;
  expect(guidance(decode(JSON.stringify(old)).state)).toBeNull();
  expect(guidance(s)?.target).toBe("plant");
  expect(command(s, { type: "hire", job: "water" })).toContain("住宅");
  expect(command(s, { type: "build", kind: "house", tile: 33 })).toBe("");
  expect(command(s, { type: "skipGuide" })).toBe("");
  expect(guidance(decode(encode(s, 0)).state)).toBeNull();
});

it("初出撃の進行と追跡解除を保存し、報酬も雇用費も従来通り", () => {
  let s = initial();
  grow(s);
  harvest(s);
  s = decode(encode(s, 0)).state;
  expect(guidance(s)?.target).toBe("follow");
  command(s, { type: "stopFollow" });
  s = decode(encode(s, 0)).state;
  expect(s.tutorial).toBe("manual");
  run(s, 240);
  expect(s.money).toBe("74");
  expect(guidance(s)?.target).toBe("build");
  expect(command(s, { type: "build", kind: "house", tile: 33 })).toBe("");
  expect(guidance(s)?.target).toBe("staff");
  expect(command(s, { type: "hire", job: "plant" })).toBe("");
  expect(s.money).toBe("4");
  expect(guidance(s)).toBeNull();
});

it("ボス勝利後は次の章へ進み、離席では新規Waveを始めない", () => {
  const s = initial();
  s.best = 9;
  s.sortieMode = "advance";
  command(s, { type: "wave", wave: 10 });
  grow(s);
  harvest(s);
  s.units[0].x = gate.x;
  s.enemies[0].x = gate.x;
  s.enemies[0].hp = 1;
  tick(s);
  expect([s.result, s.best, s.money]).toEqual(["won", 10, "329"]);
  command(s, { type: "away", wave: 0 });
  const restored = resume(decode(encode(s, 0)), 60000).save.state;
  expect([restored.wave, restored.best]).toEqual([10, 10]);
  run(restored, 30);
  expect([restored.wave, restored.result]).toEqual([11, "fight"]);
  expect(restored.enemies).toHaveLength(waves[10].count);
});

it("敗北後は前のWaveに移動しても育成・離席で自動出撃しない", () => {
  const s = initial();
  command(s, { type: "sortieMode", mode: "single" });
  s.best = 1;
  command(s, { type: "wave", wave: 2 });
  finishBattle(s);
  expect(s.result).toBe("lost");
  expect(command(s, { type: "selectWave", wave: 1 })).toBe("");
  grow(s);
  harvest(s);
  const restored = resume(decode(encode(s, 0)), 60000).save.state;
  expect([
    restored.result,
    restored.units.length,
    restored.enemies.length,
  ]).toEqual(["idle", 1, 0]);
  expect(command(restored, { type: "wave", wave: 1 })).toBe("");
  finishBattle(restored);
  expect([restored.result, restored.money]).toEqual(["won", "64"]);
});

it("旧セーブの勝利画面から報酬を重複せず次のWaveへ進む", () => {
  const s = initial();
  grow(s);
  harvest(s);
  finishBattle(s);
  const old = JSON.parse(encode(s, 0));
  delete old.state.preparing;
  delete old.state.sortieMode;
  old.state.repeat = false;
  old.state.restart = 0;
  const loaded = decode(JSON.stringify(old)).state;
  run(loaded, 30);
  expect([loaded.wave, loaded.best, loaded.money]).toEqual([2, 1, "74"]);
});

it("回収係の積載は最初1個で、研究が次の運搬にも反映される", () => {
  const s = withHouse();
  s.money = "200";
  expect(command(s, { type: "hireCollector" })).toBe("");
  for (let i = 0; i < 3; i++) putDrop(s, 8);
  run(s, 10);
  expect(s.cart.load).toBe(1);
  expect(command(s, { type: "upgrade", key: "haul" })).toBe("");
  expect(decode(encode(s, 0)).state.haul).toBe(1);
  run(s, 85);
  expect(s.stock + s.cart.load).toBe(3);
});

import type { BattleEvent } from "../src/core/battleEvents";

it("戦闘演出の有無で状態が一致し、初攻略と周回の報酬内訳を区別する", () => {
  const silent = initial();
  grow(silent);
  harvest(silent);
  const shown = structuredClone(silent);
  const events: BattleEvent[] = [];
  for (let step = 0; step < 400 && shown.result === "fight"; step++) {
    tick(silent);
    tick(shown, false, (event) => events.push(event));
  }
  expect(shown).toEqual(silent);
  expect(shown.money).toBe("74");
  expect(
    events.filter((e) => e.kind === "damage" && e.gold === 5),
  ).toHaveLength(3);
  expect(events.at(-1)).toEqual({
    kind: "victory",
    wave: 1,
    first: true,
    defeated: 3,
    bounty: 15,
    bonus: 10,
  });

  expect(command(shown, { type: "wave", wave: 1 })).toBe("");
  shown.units[0].hp = slime.hp;
  const healer = {
    ...shown.units[0],
    id: shown.nextId++,
    crop: "fairy" as const,
    cool: 0,
  };
  shown.units[0].hp = slime.hp - 1;
  shown.units.push(healer);
  const start = events.length;
  for (let step = 0; step < 400 && shown.result === "fight"; step++)
    tick(shown, false, (event) => events.push(event));
  expect(events.slice(start)).toContainEqual(
    expect.objectContaining({ kind: "heal", amount: 1 }),
  );
  expect(events.at(-1)).toEqual({
    kind: "victory",
    wave: 1,
    first: false,
    defeated: 3,
    bounty: 15,
    bonus: 0,
  });
  expect(shown.money).toBe("89");
});

it("回収係が住宅を使い、旧セーブの定員超過も雇用を維持して読み込める", () => {
  const s = staffed();
  s.money = "300";
  expect(command(s, { type: "hireCollector" })).toContain("住宅");
  s.collector = true;
  const legacy = decode(encode(s, 0)).state;
  expect(legacy.collector).toBe(true);
  expect(legacy.workers).toHaveLength(3);
  expect(command(legacy, { type: "hire", job: "plant" })).toContain("住宅");
  expect(command(legacy, { type: "level", tile: 33 })).toBe("");
  expect(command(legacy, { type: "fireCollector" })).toBe("");
  expect(command(legacy, { type: "hireCollector" })).toBe("");
});

it("敵の進路は個体ごとに異なり、保存後も同じ進路を進む", () => {
  const s = initial();
  command(s, { type: "wave", wave: 1 });
  run(s, 20);
  expect(new Set(s.enemies.map((enemy) => enemy.y)).size).toBe(3);
  const copy = decode(encode(s, 0)).state;
  run(s, 20);
  run(copy, 20);
  expect(copy.enemies).toEqual(s.enemies);
});

it("レシピの魂不足を表示し、戦場のスライムを消費せずに生産する", () => {
  const s = labGame();
  Object.assign(s.lab, { era: 3, scientist: true, parts: 1, fluid: 1 });
  s.souls.slime = 3;
  s.units.push(newAlly(s, "slime", 8, 4));
  const requirements = recipeInputs("queen");
  const souls = requirements.find((need) => need.resource === "slimeSoul")!;
  expect(missingAmount(s, souls)).toBe(1);
  facility(s, "queen", 18);
  expect(produceAt(s, 18)).toContain("魂");
  s.souls.slime++;
  expect(requirements.every((need) => missingAmount(s, need) === 0)).toBe(true);
  expect(produceAt(s, 18)).toBe("");
  expect(s.units).toHaveLength(1);
  expect(s.souls.slime).toBe(0);
});

import { recentActivity } from "../src/core/statistics";

it("統計は初勝利の収支・収穫・討伐を記録し、直近60秒の外では累計だけを維持する", () => {
  const s = initial();
  grow(s);
  expect(command(s, { type: "plant", index: 0 })).toBeTruthy();
  expect(harvest(s)).toBe("");
  expect(harvest(s)).toBeTruthy();
  finishBattle(s);
  expect(s.money).toBe("74");
  expect(s.stats.discovered).toEqual(["slime"]);
  expect(s.stats.produced).toEqual({ slime: 1 });
  expect(s.stats.kills).toEqual({ slime: 3 });
  expect(s.stats.income).toEqual({
    bounty: "15",
    bonus: "10",
    sale: "0",
    refund: "0",
    mission: "0",
    mining: "0",
  });
  expect(s.stats.expense.seed).toBe("1");
  expect(recentActivity(s)).toMatchObject({
    income: "25",
    expense: "1",
    produced: 1,
    kills: 3,
  });
  for (let i = 0; i < 600; i++) tick(s, true);
  expect(recentActivity(s)).toMatchObject({
    income: "0",
    expense: "0",
    produced: 0,
    kills: 0,
  });
  expect(decode(encode(s, 0)).state.stats).toEqual(s.stats);
});

it("建設プレビューと拒否された操作は統計を変更せず、取引成立時だけ分類する", () => {
  const s = withHouse();
  s.money = "1500";
  expect(placementError(s, { type: "build", tile: 18, kind: "bed" })).toBe("");
  expect(s.stats.expense.construction).toBe("0");
  for (const action of [
    { type: "hireCollector" },
    { type: "build", tile: 18, kind: "bed" },
    { type: "land" },
    { type: "upgrade", key: "power" },
  ] as const)
    expect(command(s, action)).toBe("");
  expect(command(s, { type: "build", tile: 18, kind: "bed" })).toBeTruthy();
  s.stock = 3;
  expect(command(s, { type: "sell" })).toBe("");
  expect(command(s, { type: "sell" })).toBeTruthy();
  expect(s.stats.expense).toEqual({
    seed: "0",
    hire: "40",
    research: "100",
    construction: "60",
    land: "500",
  });
  expect(s.stats.income.sale).toBe("6");
  expect(s.money).toBe("806");
});

it("統計のない旧セーブは現存する仲間・魂を発見済みにして累計をゼロから始める", () => {
  const s = initial();
  expect(
    command(s, { type: "reserve", index: 0, crop: "slime", count: 1 }),
  ).toBe("");
  grow(s);
  expect(harvest(s)).toBe("");
  s.souls.mash = 1;
  const legacy = JSON.parse(encode(s, 0));
  delete legacy.state.stats;
  const { state: copy } = decode(JSON.stringify(legacy));
  expect(copy.money).toBe(s.money);
  expect(copy.stats.startedAt).toBe(s.clock);
  expect(copy.stats.discovered).toEqual(["slime", "mash"]);
  expect(copy.stats.produced).toEqual({});
  expect(copy.stats.expense.seed).toBe("0");
  expect(
    command(copy, { type: "reserve", index: 0, crop: "slime", count: 0 }),
  ).toBe("");
  expect(copy.stats.produced).toEqual({});
  expect(decode(encode(copy, 0)).state.stats).toEqual(copy.stats);
});

it("離席中の生産・討伐・収支を復帰時に保存し、同じ離席期間を重複計上しない", () => {
  const s = staffed();
  s.best = 1;
  expect(command(s, { type: "away", wave: 1 })).toBe("");
  const result = resume(decode(encode(s, 0)), 120000);
  const after = result.save.state;
  expect(after.stats.produced.slime).toBeGreaterThan(0);
  expect(after.stats.kills.slime).toBeGreaterThan(0);
  expect(after.stats.income.bonus).toBe("0");
  expect(
    Number(after.stats.income.bounty) - Number(after.stats.expense.seed),
  ).toBe(result.gold);
  expect(Number(after.money) - Number(s.money)).toBe(result.gold);
  const restored = decode(encode(after, 120000));
  expect(resume(restored, 120000).steps).toBe(0);
  expect(restored.state.stats).toEqual(after.stats);
  expect(restored.state.stats.recent.length).toBeLessThanOrEqual(60);
});

it("自動攻略は敗北を繰り返すと低Waveへ戻り、補充後に周回する", () => {
  const s = initial();
  s.best = 2;
  s.sortieMode = "advance";
  expect(command(s, { type: "recovery", mode: "manual", minimum: 1 })).toBe("");
  expect(command(s, { type: "wave", wave: 3 })).toBe("");
  for (const expected of [2, 1, 1]) {
    finishBattle(s);
    run(s, 30);
    expect(s.result).toBe("lost");
    const ally = newAlly(s, "slime", gate.x, gate.y);
    s.units.push(ally);
    tick(s);
    expect([s.result, s.wave, s.sortieMode]).toEqual([
      "fight",
      expected,
      "repeat",
    ]);
    s.units = [];
  }
});

it("単発の勝利後は次Waveを選んで停止。過去Waveへ切り替え、停止予約を保存しても次戦は始まらない", () => {
  const s = initial();
  command(s, { type: "sortieMode", mode: "single" });
  grow(s);
  harvest(s);
  finishBattle(s);
  run(s, 35);
  expect([s.result, s.wave, s.restart]).toEqual(["won", 2, 0]);
  expect(command(s, { type: "selectWave", wave: 1 })).toBe("");
  expect(s.sortieMode).toBe("single");
  expect(command(s, { type: "sortieMode", mode: "repeat" })).toBe("");
  expect(command(s, { type: "wave", wave: 1 })).toBe("");
  expect(command(s, { type: "stopSortie" })).toBe("");
  const restored = decode(encode(s, 0)).state;
  expect(restored.result).toBe("fight");
  const farmOnly = decode(encode(restored, 0));
  expect(command(farmOnly.state, { type: "away", wave: 0 })).toBe("");
  const away = resume(farmOnly, 10000);
  expect(away.wave).toBe(0);
  expect(away.save.state.enemies).toEqual(restored.enemies);
  expect(away.save.state.stats.income).toEqual(restored.stats.income);
  finishBattle(restored);
  run(restored, 35);
  expect(restored.result).not.toBe("fight");
  expect(restored.restart).toBe(0);
  expect(restored.stats.income.bonus).toBe("10");
});

it("残高0で回収係を解雇しても積載素材を一度だけ売却でき、旧セーブも復帰する", () => {
  const s = withHouse();
  s.money = "0";
  s.collector = true;
  s.cart.load = 1;
  expect(command(s, { type: "fireCollector" })).toBe("");
  expect(command(s, { type: "fireCollector" })).toBeTruthy();
  expect([s.stock, s.cart.load]).toEqual([1, 0]);
  expect(command(s, { type: "sell" })).toBe("");
  expect(s.money).toBe("2");
  const old = JSON.parse(encode(s, 0));
  old.version = 6;
  old.state.money = "0";
  old.state.cart.load = 1;
  delete old.state.sortieMode;
  old.state.repeat = true;
  const restored = decode(JSON.stringify(old)).state;
  expect([restored.sortieMode, restored.stock, restored.cart.load]).toEqual([
    "repeat",
    1,
    0,
  ]);
  expect(command(restored, { type: "sell" })).toBe("");
  expect(restored.money).toBe("2");
});

it("離席中は許可された攻略済みWaveだけで復帰し、同じ期間を二重計上しない", () => {
  const s = initial();
  s.best = 1;
  s.sortieMode = "advance";
  expect(command(s, { type: "recovery", mode: "manual", minimum: 1 })).toBe("");
  expect(command(s, { type: "wave", wave: 2 })).toBe("");
  finishBattle(s);
  grow(s);
  expect(harvest(s)).toBe("");
  expect(command(s, { type: "away", wave: 0 })).toBe("");
  expect(resume(decode(encode(s, 0)), 40000).save.state.result).toBe("lost");
  expect(command(s, { type: "away", wave: 1 })).toBe("");
  const fallback = resume(decode(encode(s, 0)), 40000);
  expect([
    fallback.wave,
    fallback.save.state.best,
    fallback.save.state.sortieMode,
  ]).toEqual([1, 1, "repeat"]);
  expect(fallback.gold).toBeGreaterThanOrEqual(15);
  expect(fallback.save.state.stats.income.bounty).toBe(String(fallback.gold));
  expect(fallback.save.state.stats.income.bonus).toBe("0");
  const after = decode(encode(fallback.save.state, 40000));
  expect(resume(after, 40000).gold).toBe(0);
});

it("自動購入停止中は予約済みの種代も徴収せず、育成・手作業・再開は可能", () => {
  const s = staffed();
  command(s, { type: "sortieMode", mode: "single" });
  expect(command(s, { type: "plant", index: 0 })).toBe("");
  expect(command(s, { type: "water", index: 0 })).toBe("");
  tick(s);
  expect(s.workers[0].target).not.toBeNull();
  expect(command(s, { type: "selectWave", wave: 1 })).toBe("");
  expect(command(s, { type: "recovery", mode: "pause", minimum: 4 })).toBe("");
  const result = resume(decode(encode(s, 0)), 60000);
  const after = result.save.state;
  expect(result.gold).toBe(0);
  expect(after.units).toHaveLength(1);
  expect(after.workers[0].target).toBeNull();
  expect(command(after, { type: "plant", index: 1 })).toBe("");
  expect(command(after, { type: "wave", wave: 1 })).toBe("");
  run(after, 60);
  expect(Number(after.stats.expense.seed)).toBeGreaterThan(2);

  const pond = villageGame("pond");
  command(pond, { type: "sortieMode", mode: "single" });
  expect(command(pond, { type: "hire", job: "pond" })).toBe("");
  expect(command(pond, { type: "selectWave", wave: 1 })).toBe("");
  expect(command(pond, { type: "recovery", mode: "pause", minimum: 4 })).toBe(
    "",
  );
  run(pond, 100);
  expect(pond.stats.expense.seed).toBe("0");
  expect(tendSite(pond)).toBe("");
  pond.feed = 2;
  run(pond, 300);
  expect(pond.stats.produced.turtle).toBe(2);
  expect(pond.stats.expense.seed).toBe("4");
});

it("初発見のNEWは図鑑を確認するまで保存され、同じ種類の生産で再登録されない", () => {
  const s = initial();
  s.plots[0].stage = "ready";
  expect(harvest(s)).toBe("");
  expect(decode(encode(s, 0)).state.stats.unreadDiscoveries).toEqual(["slime"]);
  const old = JSON.parse(encode(s, 0));
  delete old.state.stats.unreadDiscoveries;
  expect(decode(JSON.stringify(old)).state.stats.unreadDiscoveries).toEqual([]);
  expect(command(s, { type: "readDiscovery", species: "slime" })).toBe("");
  s.plots[1].stage = "ready";
  expect(harvest(s, 1)).toBe("");
  expect(s.stats.discovered).toEqual(["slime"]);
  expect(s.stats.unreadDiscoveries).toEqual([]);
});

it("農場3職種の達成は一度だけ記録し、旧セーブの配置も移行する", () => {
  const s = withHouse();
  s.money = "300";
  for (const job of ["plant", "water"] as const)
    expect(command(s, { type: "hire", job })).toBe("");
  expect(s.stats.automationReached).toBe(false);
  expect(command(s, { type: "hire", job: "harvest" })).toBe("");
  expect(s.stats.automationReached).toBe(true);
  const legacy = JSON.parse(encode(s, 0));
  delete legacy.state.stats.automationReached;
  expect(decode(JSON.stringify(legacy)).state.stats.automationReached).toBe(
    true,
  );
  expect(command(s, { type: "fire", id: s.workers[0].id })).toBe("");
  expect(decode(encode(s, 0)).state.stats.automationReached).toBe(true);
});

it("1000桁の資金から種代1 Gを払い、累計と旧セーブの数字を保存する", () => {
  const s = initial();
  const amount = 10n ** 999n;
  s.money = amount.toString();
  s.stats.income.bounty = s.money;
  expect(command(s, { type: "plant", index: 0 })).toBe("");
  expect(s.money).toBe((amount - 1n).toString());
  expect(s.stats.expense.seed).toBe("1");
  const restored = decode(encode(s, 0));
  expect(restored.state.money).toBe(s.money);
  expect(restored.state.stats.income.bounty).toBe(amount.toString());
  const historical = JSON.parse(encode(s, 0));
  historical.state.stats.income.bounty = "1.234e+24";
  expect(decode(JSON.stringify(historical)).state.stats.income.bounty).toBe(
    "1234000000000000000000000",
  );
  historical.state.stats.income.bounty = "1e1000000000";
  expect(() => decode(JSON.stringify(historical))).toThrow();
});

it("旧セーブの第2章勝利から第3章へ進み、初攻略と次Waveを保存する", () => {
  const s = initial();
  s.best = 20;
  s.wave = 20;
  s.money = "10000";
  s.longevity = 2;
  s.power = 3;
  s.result = "won";
  const legacy = JSON.parse(encode(s, 0));
  delete legacy.state.frontierLevel;
  const migrated = decode(JSON.stringify(legacy)).state;
  expect(migrated.frontierLevel).toBe(0);
  expect(migrated.restart).toBe(0);
  expect(command(migrated, { type: "selectWave", wave: 21 })).toBe("");
  const definition = waveDefinition(21);
  expect(definition.count).toBe(5);
  expect(waveDefinition(30).count).toBe(3);
  expect(waveDefinition(40).hp).toBeGreaterThan(waveDefinition(30).hp);
  expect(waveDefinition(maxWave).count).toBe(maxWaveEnemies);
  expect(command(s, { type: "wave", wave: 22 })).toBeTruthy();
  for (let i = 0; i < 20; i++) {
    const crop = i < 6 ? "turtle" : "koi";
    s.units.push({
      id: s.nextId++,
      crop,
      x: 8,
      y: 4,
      hp: fighters[crop].hp,
      cool: 0,
      hit: 0,
    });
  }
  expect(command(s, { type: "wave", wave: 21 })).toBe("");
  s.sortieMode = "advance";
  const copy = decode(encode(s, 0)).state;
  finishBattle(copy, 1500);
  expect([copy.result, copy.best]).toEqual(["won", 21]);
  expect(BigInt(copy.money)).toBe(
    10000n + BigInt(definition.bounty) * 5n + BigInt(definition.bonus),
  );
  run(copy, 30);
  expect([copy.result, copy.wave]).toEqual(["fight", 22]);
  expect(decode(encode(copy, 0)).state).toEqual(copy);
});

it("大きなWaveの離席報酬を一度だけ加算し、未攻略のWaveへ進めない", () => {
  const s = initial();
  s.best = 100000;
  s.wave = s.best;
  s.money = (10n ** 100n).toString();
  const u = {
    id: s.nextId++,
    crop: "koi" as const,
    x: 14,
    y: 4,
    hp: 22,
    cool: 0,
    hit: 0,
  };
  s.units.push(u);
  expect(command(s, { type: "wave", wave: s.wave })).toBe("");
  expect(command(s, { type: "away", wave: s.wave })).toBe("");
  s.enemies[0].hp = 1;
  s.enemies[0].cool = 4;
  const original = s.money;
  const result = resume(decode(encode(s, 0)), 200);
  const reward = String(waveDefinition(100000).bounty);
  expect(result.gold).toBe(reward);
  expect(result.save.state.money).toBe(
    (BigInt(original) + BigInt(reward)).toString(),
  );
  const copy = decode(encode(result.save.state, 200));
  expect(resume(copy, 200).gold).toBe(0);
  expect(copy.state.best).toBe(100000);
  expect(copy.state.stats.income.bonus).toBe("0");
});

it("継続軍団研究は条件と費用を検証し、既存と新規の仲間に反映する", () => {
  const s = labGame();
  s.money = "100000";
  Object.assign(s.lab, { scientist: true, era: 3, points: 10 });
  expect(command(s, { type: "frontierStudy" })).toContain("スキルツリー");
  s.stats.enemyKills.sprig = 30;
  expect(command(s, { type: "unlockSkill", id: "frontier" })).toBe("");
  s.plots[0].stage = "ready";
  expect(harvest(s)).toBe("");
  s.units[0].hp -= 2;
  expect(command(s, { type: "frontierStudy" })).toBe("");
  expect(command(s, { type: "frontierStudy" })).toBe("");
  expect(command(s, { type: "frontierStudy" })).toContain("ポイント");
  expect(s.stats.expense.research).toBe("52000");
  expect(s.units[0].hp).toBe((slime.hp + 4) * 4 - 2);
  s.plots[1].stage = "ready";
  expect(harvest(s, 1)).toBe("");
  expect(s.units[1].hp).toBe((slime.hp + 4) * 4);
  expect(decode(encode(s, 0)).state.frontierLevel).toBe(2);
});

it("v3の住宅と待機部隊を引き継ぎ、購入した上限研究を寿命に移す", () => {
  const s = withHouse();
  s.best = 20;
  expect(command(s, { type: "wave", wave: 21 })).toBe("");
  s.enemies[0].hp = legacyEnemyHP(21) / 2;
  const veteran = newAlly(s, "slime", 4, 4);
  s.nextId = veteran.id + 1;
  const old = JSON.parse(encode(s, 0));
  old.version = 3;
  old.state.army = 2;
  delete old.state.longevity;
  old.state.queue = [{ ...veteran, expires: undefined, hp: 12 }];
  const migrated = decode(JSON.stringify(old)).state;
  expect(beds(migrated)).toBe(3);
  expect(migrated.longevity).toBe(2);
  expect(migrated.units[0]).toMatchObject({
    id: veteran.id,
    expires: 1050,
    hp: slime.hp,
  });
  expect(migrated.enemies[0].hp).toBe(
    Math.round(previousWaveDefinition(21).hp / 2),
  );
  expect(decode(encode(migrated, 0)).state).toEqual(migrated);
});

it("取り置きと牧場の親も寿命で消え、給餌済みの育成は完了する", () => {
  const s = villageGame("ranch");
  const ranch = s.sites.find((b) => b.kind === "ranch")!;
  const [x, y] = [s.plots[0].tile % 8, Math.floor(s.plots[0].tile / 8)];
  s.held.push({
    ...newAlly(s, "mash", x, y),
    home: s.plots[0].tile,
    expires: 1,
  });
  expect(tendSite(s)).toBe("");
  s.feed = 1;
  expect(tendSite(s)).toBe("");
  s.held.push({
    ...newAlly(s, "slime", x, y),
    home: s.plots[0].tile,
    expires: 1,
  });
  tick(s, true);
  expect(ranch.batch?.parent).toBeUndefined();
  expect(s.held).toHaveLength(0);
  const reopened = decode(encode(s, 0)).state;
  run(reopened, 120);
  expect(tendSite(reopened)).toBe("");
  expect(reopened.units.at(-1)?.crop).toBe("boar");
  expect(tendSite(reopened)).toBe("");
  expect(reopened.sites.find((b) => b.kind === "ranch")?.batch?.seeking).toBe(
    true,
  );
});

it("第3章以降は強さ、敵の数、後半ボスの随伴部隊が増える", () => {
  for (const key of ["count", "hp", "damage"] as const) {
    expect(waveDefinition(51)[key]).toBeGreaterThan(waveDefinition(31)[key]);
    expect(waveDefinition(31)[key]).toBeGreaterThan(waveDefinition(21)[key]);
  }
  const s = initial();
  s.best = 199;
  s.stock = stockLimit(s);
  for (let i = 0; i < economy.buffer; i++)
    s.drops.push({ id: s.nextId++, x: 10, y: 4, expires: 300, soul: null });
  expect(command(s, { type: "wave", wave: 151 })).toBe("");
  expect(s.enemies).toHaveLength(maxWaveEnemies);
  expect(new Set(s.enemies.map((e) => e.enemy))).toEqual(
    new Set(["sprig", "fang", "shell", "wisp", "spore", "maul"]),
  );
  s.enemies[0].hp = 1;
  s.enemies[0].x = 9;
  s.units.push(newAlly(s, "slime", gate.x, gate.y));
  tick(s);
  expect(s.enemies).toHaveLength(maxWaveEnemies - 1);
  expect(s.drops).toHaveLength(economy.buffer + 1);
  expect(decode(encode(s, 0)).state).toEqual(s);
  expect(waveDefinition(150).count).toBeGreaterThan(waveDefinition(40).count);
  expect(enemyKind(150, 0)).toBe("warden");
  expect(enemyKind(150, 1)).not.toBe("warden");
});

it("範囲攻撃は近くの味方を巻き込み、離れた仲間や門より手前の仲間を守る", () => {
  const s = initial();
  s.best = 50;
  expect(command(s, { type: "wave", wave: 51 })).toBe("");
  const spore = s.enemies.find((e) => e.enemy === "spore")!;
  s.enemies = [Object.assign(spore, { x: 9, y: 4 })];
  const near = newAlly(s, "slime", 8, 4);
  const beside = newAlly(s, "slime", 8, 4.8);
  const apart = newAlly(s, "slime", 8, 7.5);
  const marching = newAlly(s, "slime", 6, 4);
  s.units = [near, beside, apart, marching];
  for (const ally of s.units) ally.cool = 10;
  tick(s);
  expect(spore.windup).toMatchObject({ until: s.clock + 5, gate: false });
  expect(s.fallen).toBe(0);
  run(s, 4);
  expect(s.fallen).toBe(0);
  tick(s);
  expect(spore.windup).toBeUndefined();
  expect(spore.cool).toBe(32);
  expect(s.units.map((unit) => unit.id)).toContain(marching.id);
  expect(s.units.map((unit) => unit.id)).toContain(apart.id);
  expect(s.souls.slime).toBe(2);
  expect(s.fallen).toBe(2);
  expect(s.gateHP).toBe(gate.hp);
});

it("旧v5の交戦中Waveは当時の敵数と報酬で完了できる", () => {
  const s = initial();
  s.best = 50;
  command(s, { type: "wave", wave: 51 });
  const old = JSON.parse(encode(s, 0));
  old.version = 5;
  old.state.enemies = [
    { ...old.state.enemies[0], hp: 1, enemy: "sprig", x: 10 },
  ];
  old.state.advanced = true;
  old.state.lab.scientist = true;
  old.state.lab.era = 3;
  old.state.frontierLevel = 1;
  old.state.units = [
    {
      ...newAlly(s, "slime", 3, 3),
      hp: slime.hp + 2 - 3,
    },
  ];
  old.state.nextId = s.nextId;
  const loaded = decode(JSON.stringify(old)).state;
  expect(loaded.legacyBattle).toBe(true);
  expect(loaded.units[0].hp).toBe((slime.hp + 2) * 2 - 3);
  expect(decode(encode(loaded, 0)).state).toEqual(loaded);
  loaded.units.push(newAlly(loaded, "thorn", 8, 4));
  tick(loaded);
  const def = previousWaveDefinition(51);
  expect(loaded.money).toBe(
    (50n + BigInt(def.bounty) + BigInt(def.bonus)).toString(),
  );
  expect(loaded.legacyBattle).toBeUndefined();
  expect(command(loaded, { type: "wave", wave: 51 })).toBe("");
  expect(loaded.enemies).toHaveLength(waveDefinition(51).count);
});

it("建設、雇用、継続研究の価格が指数で増え、巨額の建設費も正確に支払う", () => {
  const s = withHouse();
  s.money = (10n ** 100n).toString();
  s.lots = 3;
  const tiles = Array.from(
    { length: 32 },
    (_, i) => 64 + Math.floor(i / 4) * 16 + (i % 4) * 2,
  );
  for (const tile of tiles) {
    const cost = BigInt(buildCost(s, "house"));
    const before = BigInt(s.money);
    expect(command(s, { type: "build", kind: "house", tile })).toBe("");
    expect(BigInt(s.money)).toBe(before - cost);
    expect(BigInt(buildCost(s, "house"))).toBe(cost * 4n);
  }
  expect(BigInt(buildCost(s, "house"))).toBeGreaterThan(
    BigInt(Number.MAX_SAFE_INTEGER),
  );
  for (let i = 0; i < 10; i++)
    expect(command(s, { type: "hire", job: "farmer" })).toBe("");
  expect(BigInt(hireCost(s, "farmer"))).toBeGreaterThan(1000000n);
  s.frontierLevel = 70;
  expect(frontierCost(s)).toBe(4000n * 12n ** 70n);
});

it("大軍の描画枠を超えても新しい収穫個体を移動中に選ぶ", () => {
  const s = initial();
  command(s, { type: "selectWave", wave: 1 });
  for (let i = 0; i < 140; i++)
    s.units.push(newAlly(s, "slime", gate.x, gate.y));
  s.plots[0].stage = "ready";
  expect(harvest(s)).toBe("");
  const recruit = s.units.at(-1)!;
  for (let i = 0; i < 15; i++) {
    expect(recruit.x).toBeLessThan(gate.x);
    const visible = visibleAllies(s.units);
    expect(visible).toHaveLength(120);
    expect(visible).toContain(recruit);
    tick(s);
  }
  run(s, 15);
  expect(recruit.x).toBe(gate.x);
});

it("Wave 4-1と6-1では同じ頭数の混成軍がスライム軍より強い", () => {
  const formation: Species[] = [
    "turtle",
    "thorn",
    "thorn",
    "koi",
    "mash",
    "slime",
    "fairy",
  ];
  for (const [wave, research] of [
    [31, 0],
    [51, 3],
  ]) {
    const results = [false, true].map((mixed) => {
      const s = initial();
      s.best = wave - 1;
      s.power = 3;
      s.frontierLevel = research;
      s.skills.push("slimeGuard", "thornVolley", "frontier");
      for (let i = 0; i < 48; i++) {
        const crop = mixed ? formation[i % formation.length] : "slime";
        s.units.push(newAlly(s, crop, gate.x, gate.y));
      }
      expect(command(s, { type: "wave", wave })).toBe("");
      finishBattle(s, 900);
      return { result: s.result, fallen: s.fallen, gateHP: s.gateHP };
    });
    expect(results[1].result).toBe("won");
    expect(results[1].fallen).toBeLessThan(results[0].fallen);
    expect(results[1].gateHP).toBeGreaterThanOrEqual(results[0].gateHP);
  }
});

it("後半ボスではソーンの継続補充、生産速度、継続研究が戦力に影響する", () => {
  const play = (wave: number, level: number, research = 0) => {
    const s = initial();
    s.money = "5000";
    s.power = 3;
    s.frontierLevel = research;
    s.best = wave - 1;
    s.unlocked.push("thorn");
    for (const site of s.sites) if (site.kind === "bed") site.level = level;
    for (const p of s.plots) p.plan = "thorn";
    expect(command(s, { type: "selectWave", wave })).toBe("");
    const farm = () => {
      for (const [index, plot] of s.plots.entries()) {
        const type = (
          {
            empty: "plant",
            seed: "water",
            wet: null,
            ready: "harvest",
          } as const
        )[plot.stage];
        if (type) expect(command(s, { type, index })).toBe("");
      }
    };
    for (let i = 0; i < 1800; i++) {
      if (i % 10 === 0) farm();
      tick(s);
    }
    const ready = s.units.length;
    const produced = s.stats.produced.thorn!;
    expect(ready).toBeLessThan(produced);
    expect(command(s, { type: "wave", wave })).toBe("");
    for (let i = 0; i < 1800 && s.result === "fight"; i++) {
      if (i % 10 === 0) farm();
      tick(s);
    }
    return [s.result, ready, s.stats.produced.thorn! - produced];
  };
  expect(play(40, 1)).toEqual(["won", 28, 0]);
  expect(play(40, 3)).toEqual(["won", 60, 4]);
  expect(play(50, 3)).toEqual(["lost", 60, 4]);
  expect(play(50, 3, 2)).toEqual(["won", 60, 0]);
  const boss = waveDefinition(100);
  expect(boss.hp).toBeGreaterThan(waveDefinition(50).hp * 3);
  expect(boss.damage).toBeGreaterThan(waveDefinition(50).damage);
  expect(Number.isSafeInteger(waveDefinition(maxWave).hp)).toBe(true);
});

it("管理人と施設NPCが親の移送、購入、加工、出撃を離席中も続ける", () => {
  const s = villageGame("ranch");
  s.money = "10000";
  s.souls.slime = 2;
  s.stock = 30;
  for (const [job, tile] of [
    ["pond", 19],
    ["pier", 20],
  ] as const) {
    expect(command(s, { type: "unlockSkill", id: job })).toBe("");
    expect(command(s, { type: "build", kind: job, tile })).toBe("");
  }
  expect(command(s, { type: "build", kind: "house", tile: 1 })).toBe("");
  facility(s, "feed", 21);
  facility(s, "gear", 22);
  for (const job of ["farmer", "ranch", "pond", "pier"] as const)
    expect(command(s, { type: "hire", job })).toBe("");
  expect(command(s, { type: "away", wave: 0 })).toBe("");
  const after = resume(decode(encode(s, 0)), 112000).save.state;
  expect(after.plots.every((p) => p.plan === "slime")).toBe(true);
  expect(after.held).toHaveLength(0);
  for (const kind of ["slime", "boar", "turtle", "fin"])
    expect(after.units.some((u) => u.crop === kind)).toBe(true);
  expect(after.sites.find((b) => b.kind === "ranch")!.batch!.parent?.crop).toBe(
    "mash",
  );
  expect(after.stock).toBeLessThan(30);
  expect(after.stats.expense.seed).not.toBe("0");
  expect(decode(encode(after, 112000)).state).toEqual(after);
});

it("牧畜員だけでも親を育てて繁殖を始められる", () => {
  const s = villageGame("ranch");
  s.feed = 5;
  expect(command(s, { type: "hire", job: "ranch" })).toBe("");
  for (let i = 0; i < 500; i++) tick(s, true);
  expect(s.stats.expense.seed).toBe("3");
  expect(s.stats.produced.mash).toBe(3);
  expect(s.stats.produced.boar).toBeGreaterThan(0);
  expect(s.units.some((u) => u.crop === "boar")).toBe(true);
});

it("敵の種類別討伐を保存し、旧セーブの畑係と未回収の魂を移行する", () => {
  const s = staffed();
  s.best = 3;
  s.money = "500";
  expect(command(s, { type: "wave", wave: 4 })).toBe("");
  expect(new Set(s.enemies.map((u) => u.enemy)).size).toBeGreaterThan(2);
  const target = s.enemies[1];
  target.hp = 1;
  s.units.push(newAlly(s, "thorn", target.x - 0.1, target.y));
  tick(s);
  expect(s.stats.enemyKills.fang).toBe(1);
  const old = JSON.parse(encode(s, 0));
  old.version = 4;
  old.state.drops.push({
    id: old.state.nextId++,
    expires: s.clock + 300,
    x: 9,
    y: 4,
    soul: "mash",
  });
  const migrated = decode(JSON.stringify(old)).state;
  expect(migrated.workers.every((w) => w.job === "farmer")).toBe(true);
  expect(migrated.souls.mash).toBe(1);
  expect(migrated.drops.every((d) => !d.soul)).toBe(true);
  expect(decode(encode(migrated, 0)).state.souls.mash).toBe(1);
});

it("待機中の半tickを保存し、実費の半額だけを一度還元する", () => {
  const s = initial();
  command(s, { type: "selectWave", wave: 1 });
  grow(s);
  harvest(s);
  grow(s, 1);
  harvest(s, 1);
  expect(s.units.map((u) => u.cost?.gold)).toEqual([12, 12]);
  for (const u of s.units) {
    u.x = gate.x;
    u.y = gate.y;
    u.expires = s.clock + 1;
  }
  tick(s);
  expect(s.units).toHaveLength(2);
  const restored = decode(encode(s, 0)).state;
  tick(restored);
  expect(restored.units).toHaveLength(0);
  expect(restored.stats.income.refund).toBe("1");
  expect(restored.money).toBe("49");
  expect(restored.souls.slime).toBe(0);
  const again = resume(decode(encode(restored, 0)), 8000);
  expect(again.gold).toBe(0);
  expect(again.save.state.money).toBe("49");
});

it("実際に消費した養殖の原価を按分し、還元の端数と上限を守る", () => {
  const s = villageGame("pond");
  const site = s.sites.find((b) => b.kind === "pond")!;
  s.feed = 2;
  expect(tendSite(s)).toBe("");
  expect(tendSite(s)).toBe("");
  run(s, 180);
  expect(tendSite(s)).toBe("");
  expect(tendSite(s)).toBe("");
  expect(s.units.map((u) => u.cost)).toEqual([
    { gold: 24, feed: 12 },
    { gold: 24, feed: 12 },
  ]);
  const [a, b] = s.units;
  a.expires = s.clock + 1;
  b.expires = s.clock + 2;
  run(s, 1);
  expect(s.refundRemainder.feed).toBe(12);
  const copy = decode(encode(s, 0)).state;
  run(copy, 1);
  expect(copy.feed).toBe(1);
  expect(copy.stats.income.refund).toBe("2");
  expect(copy.refundRemainder.feed).toBe(0);

  copy.stock = stockLimit(copy);
  copy.feed = 60;
  copy.units.push(
    newAlly(copy, "slime", 1, 1, { stock: 3, feed: 2, slimeSoul: 2 }),
  );
  copy.units[0].expires = copy.clock + 1;
  const report = resume(decode(encode(copy, 0)), 200);
  expect(report.refundOverflow).toBe(1);
  expect(report.save.state.stock).toBe(copy.stock + 1);
  expect(report.souls).toEqual({});
});

it("未記録の旧個体と一度出撃した個体は還元されない", () => {
  const s = initial();
  s.units.push(newAlly(s, "slime", gate.x, gate.y, { gold: 6 }));
  command(s, { type: "wave", wave: 1 });
  expect(s.units[0].deployed).toBe(true);
  s.units[0].expires = 1;
  tick(s);
  expect(s.stats.income.refund).toBe("0");
  const old = JSON.parse(encode(initial(), 0));
  old.version = 7;
  old.state.units = [newAlly(s, "slime", 0, 0)];
  old.state.units[0].expires = 1;
  old.state.nextId = s.nextId;
  const restored = decode(JSON.stringify(old)).state;
  tick(restored);
  expect(restored.stats.income.refund).toBe("0");
});

it("停止予約中は24時間離れても戦闘を進めず、研究は実時間の20%で保存する", () => {
  const s = labGame();
  s.lab.scientist = true;
  s.best = 1;
  s.wave = 1;
  s.units.push(newAlly(s, "slime", gate.x, gate.y, { gold: 2 }));
  command(s, { type: "wave", wave: 1 });
  command(s, { type: "stopSortie" });
  const save = decode(encode(s, 0));
  const short = resume(save, 14900);
  expect(short.steps).toBe(74);
  expect(short.points).toBe(0);
  expect(short.save.state.lab.researchRemainder).toBe(4);
  const restored = decode(encode(short.save.state, 14900));
  expect(resume(restored, 14800).points).toBe(0);
  expect(resume(restored, 15000).points).toBe(1);
  expect(resume(restored, 15000).points).toBe(0);
  const long = resume(restored, 15000 + 2 * 86400000);
  expect(long.steps).toBe(432000);
  expect(long.save.state.enemies).toEqual(s.enemies);
  expect(long.save.state.stats.income.bounty).toBe("0");
  expect(long.save.state.sortieStopped).toBe(true);
}, 30000);

it("3連勝の安定候補を使い、離席中の連続敗北で下げても未攻略Waveは始めない", () => {
  const s = staffed();
  s.money = "600";
  s.best = 45;
  s.wave = 45;
  s.waveStreaks = [{ wave: 45, wins: 3 }];
  s.recovery.minimum = 1;
  const report = resume(decode(encode(s, 0)), 140000);
  expect(report.wave).toBe(45);
  expect(report.waves.slice(0, 3)).toEqual([45, 44, 43]);
  expect(report.save.state.waveStreaks.some((entry) => entry.wave === 45)).toBe(
    false,
  );
  expect(report.save.state.best).toBe(45);
  expect(report.save.state.stats.income.bonus).toBe("0");
});

it("離席の残高0で緊急種から復帰し、オンラインと同じ還元処理を使う", () => {
  const s = staffed();
  s.best = 1;
  s.money = "0";
  s.recovery.minimum = 1;
  const report = resume(decode(encode(s, 0)), 100000);
  expect(report.produced).toBeGreaterThan(0);
  expect(report.kills).toBeGreaterThan(0);
  expect(BigInt(report.save.state.money)).toBeGreaterThan(0);
  const settled = initial();
  command(settled, { type: "stopSortie" });
  const ally = newAlly(settled, "slime", gate.x, gate.y, { gold: 2 });
  ally.expires = 10;
  settled.units.push(ally);
  const away = resume(decode(encode(settled, 0)), 4000).save.state;
  run(settled, 20);
  expect(away).toEqual(settled);
});

it("手動開始の勝利は安定候補に数えず、自動戦闘の3連勝を記録する", () => {
  const s = initial();
  s.best = 1;
  s.sortieMode = "repeat";
  const ally = newAlly(s, "thorn", gate.x, gate.y);
  s.units.push(ally);
  expect(command(s, { type: "wave", wave: 1 })).toBe("");
  const win = () => {
    for (const enemy of s.enemies)
      Object.assign(enemy, { x: gate.x + 2, hp: 1, cool: 80 });
    finishBattle(s);
  };
  win();
  expect(s.waveStreaks).toEqual([]);
  for (let wins = 1; wins <= 3; wins++) {
    run(s, 30);
    win();
    expect(stableWave(s)).toBe(wins === 3 ? 1 : 0);
  }
  expect(decode(encode(s, 0)).state.waveStreaks).toEqual([
    { wave: 1, wins: 3 },
  ]);
});

it("同じ交戦を同じ有効tickで進めると討伐・資源・寿命が一致する", () => {
  const s = initial();
  s.best = 1;
  s.sortieMode = "repeat";
  s.awayWave = 1;
  s.units.push(newAlly(s, "thorn", gate.x, gate.y, { gold: 5 }));
  expect(command(s, { type: "wave", wave: 1 })).toBe("");
  Object.assign(s.enemies[0], { x: gate.x + 1, hp: 1 });
  const offline = resume(decode(encode(s, 0)), 4000).save.state;
  run(s, 20);
  expect(s.stats.kills.thorn).toBe(1);
  expect(offline).toEqual(s);
});

it("離席中は次の種代を残し、補充が途絶えれば最後の1 Gでも種を買える", () => {
  const s = staffed();
  s.money = "1";
  s.units.push(newAlly(s, "slime", gate.x, gate.y));
  command(s, { type: "stopSortie" });
  const first = resume(decode(encode(s, 0)), 10000);
  expect(first.fundsPaused).toBe(true);
  expect(first.save.state.money).toBe("1");
  first.save.state.units = [];
  const later = resume(first.save, 40000);
  expect(later.save.state.stats.expense.seed).toBe("1");
  expect(later.save.state.money).toBe("0");
});

import { missionProgress } from "../src/core/missions";

it("メインは達成順に解放し、先に満たした勝利を受取前に反映する", () => {
  const s = decode(encode(initial(), 0)).state;
  const progress = (id: string) =>
    missionProgress(s).find((entry) => entry.mission.id === id);
  s.best = 1;
  expect(progress("first-win")?.available).toBe(false);
  expect(command(s, { type: "claimMissions", id: "first-win" })).not.toBe("");
  grow(s);
  expect(harvest(s)).toBe("");
  expect(progress("first-slime")?.complete).toBe(true);
  expect(progress("first-win")?.complete).toBe(true);
  expect(progress("farm-staff")?.available).toBe(true);
  expect(command(s, { type: "claimMissions", id: "first-win" })).toBe("");
  expect(s.stats.income.mission).toBe("8");
  expect(s.souls.slime).toBe(1);
  const copy = decode(encode(s, 0)).state;
  expect(command(copy, { type: "claimMissions", id: "first-win" })).not.toBe(
    "",
  );
  expect(copy.money).toBe(s.money);
  expect(copy.souls.slime).toBe(1);
  expect(command(copy, { type: "claimMissions" })).toBe("");
  expect(copy.stats.income.mission).toBe("12");
  expect(copy.missionClaims).toEqual({
    "first-slime:normal": true,
    "first-slime:special": true,
    "first-win:normal": true,
    "first-win:special": true,
  });
});

it("旧セーブの確実な進行を遡及し、記録のない累計を補わない", () => {
  const s = staffed();
  s.best = 3;
  s.advanced = true;
  s.studies = ["pond"];
  s.lab.scientist = true;
  s.lab.era = 1;
  s.souls.slime = 20;
  const old = JSON.parse(encode(s, 0));
  old.version = 8;
  delete old.state.missionClaims;
  delete old.state.stats;
  const copy = decode(JSON.stringify(old)).state;
  const entries = missionProgress(copy);
  expect(
    entries.filter((e) => e.mission.group === "main").every((e) => e.complete),
  ).toBe(true);
  expect(entries.find((e) => e.mission.id === "village-method")?.complete).toBe(
    true,
  );
  expect(
    entries.find((e) => e.mission.id === "pond-production")?.available,
  ).toBe(true);
  expect(entries.find((e) => e.mission.id === "new-era")?.available).toBe(true);
  expect(entries.find((e) => e.mission.id === "slime-ten")?.count).toBe(0);
  expect(entries.find((e) => e.mission.id === "enemy-thirty")?.count).toBe(0);
  expect(copy.missionClaims).toEqual({});
});

it("通常ミッションの敵素材報酬は旧倉庫枠を超えて保存でき、一度だけ加算する", () => {
  const s = initial();
  s.stats.produced.slime = 10;
  s.stats.kills.slime = 30;
  s.stock = stockLimit(s) - 2;
  s.collector = true;
  s.cart.load = 1;
  expect(command(s, { type: "claimMissions" })).toBe("");
  expect(s.stats.income.mission).toBe("14");
  expect(s.missionClaims["enemy-thirty:normal"]).toBe(true);
  const copy = decode(encode(s, 0)).state;
  expect(copy.stock).toBe(stockLimit(copy) + 1);
  expect(command(copy, { type: "claimMissions" })).not.toBe("");
  expect(copy.stats.income.mission).toBe("14");
});

it("離席中に生産した仲間でミッションが達成し、再読み込み後に受取できる", () => {
  const s = staffed();
  s.money = "500";
  s.sortieStopped = true;
  expect(missionProgress(s)[0].complete).toBe(false);
  const report = resume(decode(encode(s, 0)), 150000);
  expect(report.produced).toBeGreaterThan(0);
  const restored = decode(encode(report.save.state, report.save.savedAt)).state;
  expect(missionProgress(restored)[0].complete).toBe(true);
  expect(command(restored, { type: "claimMissions", id: "first-slime" })).toBe(
    "",
  );
  expect(
    missionProgress(decode(encode(restored, 150000)).state)[0].claimed,
  ).toBe(true);
});

it("昇格はミッションに依存せず、研究ポイントが満杯なら報酬を保留する", () => {
  const s = initial();
  s.stats.produced.slime = 6;
  s.stats.enemyKills.sprig = 6;
  expect(command(s, { type: "advance" })).toBe("");
  expect(s.missionClaims).toEqual({});
  s.best = 1;
  s.stats.automationReached = true;
  s.lab.scientist = true;
  s.lab.points = labRules.cap;
  expect(command(s, { type: "claimMissions", id: "scientist" })).toBe("");
  expect(s.notice).toContain("保管枠");
  expect(s.missionClaims["scientist:special"]).toBe(true);
  expect(s.lab.points).toBe(labRules.cap);
  expect(s.missionClaims["scientist:normal"]).toBeUndefined();
  expect(task(s, "study")).toBe("");
  expect(command(s, { type: "claimMissions", id: "scientist" })).toBe("");
  expect(s.lab.points).toBe(labRules.cap - eraResearch[0] + 1);
});

import { boost } from "../src/core/potions";
import { potions } from "../src/content/potions";

it("C2の特別報酬をv9の通常受取と分け、個別・一括で一度だけ受け取る", () => {
  const old = JSON.parse(encode(initial(), 0));
  old.version = 9;
  delete old.state.shop;
  delete old.state.battleBountyExtra;
  old.state.stats.produced.slime = 10;
  old.state.best = 1;
  old.state.missionClaims = { "first-slime:normal": true };
  const { state: s } = decode(JSON.stringify(old));
  expect(command(s, { type: "claimMissions", id: "first-slime" })).toBe("");
  expect(s.shop.medals).toBe(2);
  expect(s.shop.owned.harvest).toBe(1);
  expect(command(s, { type: "claimMissions", special: true })).toBe("");
  expect(s.shop.medals).toBe(6);
  expect(s.shop.owned.courage).toBe(1);
  const copy = decode(encode(s, 0)).state;
  expect(command(copy, { type: "claimMissions", special: true })).not.toBe("");
  expect(copy.money).toBe(initial().money);
  expect(copy.shop).toEqual(s.shop);
  expect(command(copy, { type: "claimMissions", id: "first-win" })).toBe("");
});

it("購入・使用を保存し、同種は時間だけ延長して異種を同時発動する", () => {
  const s = initial();
  expect(command(s, { type: "buyPotion", id: "harvest" })).toContain("不足");
  expect(command(s, { type: "usePotion", id: "harvest", now: 0 })).toContain(
    "所持",
  );
  s.stats.produced.slime = 1;
  command(s, { type: "claimMissions", special: true });
  expect(command(s, { type: "buyPotion", id: "harvest" })).toBe("");
  expect(s.shop.medals).toBe(0);
  s.shop.owned.wisdom = 1;
  const now = 1000;
  const duration = potions.harvest.durationMs;
  expect(command(s, { type: "usePotion", id: "harvest", now })).toBe("");
  expect(command(s, { type: "usePotion", id: "harvest", now: now + 500 })).toBe(
    "",
  );
  expect(command(s, { type: "usePotion", id: "wisdom", now })).toBe("");
  const save = decode(encode(s, now + 500));
  expect(save.state.shop.purchased.harvest).toBe(1);
  expect(save.state.shop.used.harvest).toBe(2);
  expect(save.state.shop.owned.harvest).toBe(0);
  expect(boost(save.state.shop, "harvest", now + duration - 1)).toBe(50);
  expect(boost(save.state.shop, "wisdom", now + duration - 1)).toBe(50);
  expect(boost(save.state.shop, "wisdom", now + duration)).toBe(0);
  expect(resume(save, now - 50).steps).toBe(0);
  expect(save.savedAt).toBe(now + 500);
  expect(resume(save, now + 2 * duration).save.state.shop.expires.harvest).toBe(
    now + 2 * duration,
  );
  expect(boost(save.state.shop, "harvest", save.savedAt)).toBe(0);
});

it("離席中の期限前後で生産と研究20%の加速を分ける", () => {
  const s = labGame();
  s.lab.scientist = true;
  s.sortieStopped = true;
  command(s, { type: "plant", index: 0 });
  command(s, { type: "water", index: 0 });
  const start = s.plots[0].left;
  s.shop.expires.harvest = 1300;
  s.shop.expires.wisdom = 1300;
  const report = resume(decode(encode(s, 1000)), 1800);
  expect(report.steps).toBe(4);
  expect(report.boosts).toEqual(["harvest", "wisdom"]);
  expect(report.save.state.plots[0].left).toBe(start - 5);
  expect(report.save.state.lab.progress).toBe(1);
  expect(report.save.state.lab.researchRemainder).toBe(4);
  expect(report.save.state.shop.researchCarry).toBe(50);
  const copy = decode(encode(report.save.state, 1800));
  expect(resume(copy, 1800).steps).toBe(0);
  expect(resume(copy, 2000).boosts).toEqual([]);
  expect(copy.state.plots[0].left).toBe(start - 6);
});

it("勇気は味方の攻撃だけを強め、富は通常討伐だけを加算する", () => {
  const battle = () => {
    const s = initial();
    s.units.push(newAlly(s, "thorn", gate.x, gate.y));
    expect(command(s, { type: "wave", wave: 1 })).toBe("");
    for (const e of s.enemies)
      Object.assign(e, { x: gate.x + 1, hp: 100, cool: 100 });
    return s;
  };
  const ordinary = battle();
  const enhanced = battle();
  enhanced.shop.expires.courage = 5000;
  enhanced.shop.expires.fortune = 5000;
  tick(ordinary, false, undefined, undefined, 1000);
  tick(enhanced, false, undefined, undefined, 1000);
  const damage = 100 - ordinary.enemies[0].hp;
  expect(100 - enhanced.enemies[0].hp).toBe(Math.floor(damage * 1.3));
  for (const e of enhanced.enemies) e.hp = 1;
  for (let i = 0; i < 50 && enhanced.result === "fight"; i++)
    tick(enhanced, false, undefined, undefined, 1100 + i * 50);
  expect(enhanced.result).toBe("won");
  expect(enhanced.stats.income.bounty).toBe("22");
  expect(enhanced.stats.income.bonus).toBe("10");
  expect(enhanced.shop.bountyCarry).toBe(50);
  enhanced.stock = 1;
  expect(command(enhanced, { type: "sell" })).toBe("");
  expect(enhanced.stats.income.sale).toBe("2");
  enhanced.stats.produced.slime = 1;
  command(enhanced, { type: "claimMissions", id: "first-slime" });
  expect(enhanced.stats.income.mission).toBe("4");
  const unit = newAlly(enhanced, "slime", 0, 0, { gold: 4 });
  unit.expires = enhanced.clock + 1;
  enhanced.units.push(unit);
  tick(enhanced, false, undefined, undefined, 4000);
  expect(enhanced.stats.income.refund).toBe("2");
});

it("離席戦闘では富の期限後に倒した敵に強化分を加えない", () => {
  const s = initial();
  s.best = 1;
  s.units.push(newAlly(s, "thorn", gate.x, gate.y));
  expect(command(s, { type: "wave", wave: 1 })).toBe("");
  for (const e of s.enemies) {
    Object.assign(e, { x: gate.x + 1, hp: 1, cool: 100 });
  }
  s.shop.expires.fortune = 1200;
  const save = decode(encode(s, 1000));
  const report = resume(save, 4200);
  expect(report.kills).toBe(2);
  expect(report.boosts).toEqual(["fortune"]);
  expect(save.state.stats.income.bounty).toBe("12");
  expect(save.state.battleBountyExtra).toBe("2");
  expect(save.state.shop.bountyCarry).toBe(50);
});

import { proofBalance, tapDamage } from "../src/core/renown";
import { maxAllyHP } from "../src/core/frontier";
import { supportRules } from "../src/content/renown";

it("ボス初討伐を随伴の撃破前に記録し、再戦・再読み込みで討伐の証を重複付与しない", () => {
  const s = initial();
  s.best = 29;
  expect(command(s, { type: "wave", wave: 30 })).toBe("");
  const boss = s.enemies.find((e) => e.enemy === "warden")!;
  boss.hp = 1;
  expect(command(s, { type: "tapEnemy", id: boss.id, now: 0 })).toBe("");
  expect(proofBalance(s)).toBe(3);
  expect(s.best).toBe(29);
  const restored = decode(encode(s, 0)).state;
  expect(proofBalance(restored)).toBe(3);
  for (let i = 0; i < 20; i++)
    restored.units.push(newAlly(restored, "thorn", gate.x, gate.y));
  for (const enemy of restored.enemies)
    Object.assign(enemy, { x: gate.x + 1, hp: 1, cool: 80 });
  finishBattle(restored);
  expect(restored.best).toBe(30);
  expect(restored.renown.unclearedBoss).toBe(0);
  expect(proofBalance(restored)).toBe(3);
  expect(command(restored, { type: "wave", wave: 30 })).toBe("");
  for (const enemy of restored.enemies)
    Object.assign(enemy, { x: gate.x + 1, hp: 1, cool: 80 });
  restored.units.forEach((u) => {
    u.cool = 0;
  });
  finishBattle(restored);
  expect(proofBalance(restored)).toBe(3);
});

it("旧攻略Waveから証を遡及し、最大50Lvと振り直しを保存する", () => {
  const old = JSON.parse(encode(initial(), 0));
  old.version = 10;
  old.state.best = 509;
  old.state.money = "1000";
  delete old.state.renown;
  const { state: s } = decode(JSON.stringify(old));
  expect(proofBalance(s)).toBe(50);
  const baseCost = BigInt(buildCost(s, "house"));
  for (let i = 0; i < 50; i++)
    expect(command(s, { type: "trainPassive", id: "construction" })).toBe("");
  expect(command(s, { type: "trainPassive", id: "construction" })).toBe(
    "最大レベルです",
  );
  expect(command(s, { type: "trainPassive", id: "hire" })).toContain("不足");
  expect(BigInt(buildCost(s, "house"))).toBe((baseCost + 1n) / 2n);
  expect(BigInt(buildCost(s, "road"))).toBeGreaterThan(0n);
  const copy = decode(encode(s, 0)).state;
  expect(proofBalance(copy)).toBe(0);
  expect(command(copy, { type: "resetPassives" })).toBe("");
  expect(copy.money).toBe("900");
  expect(proofBalance(copy)).toBe(50);
  expect(command(copy, { type: "resetPassives" })).not.toBe("");
  expect(proofBalance(decode(encode(copy, 0)).state)).toBe(50);
});

it("タップ研究と共通0.3秒の間隔を適用し、介入した勝利を安定勝利に数えない", () => {
  const s = initial();
  s.money = "300";
  s.best = 1;
  s.sortieMode = "repeat";
  s.waveStreaks = [{ wave: 1, wins: 2 }];
  expect(command(s, { type: "studyTap" })).toBe("");
  expect(tapDamage(s)).toBe(5);
  expect(command(s, { type: "wave", wave: 1 })).toBe("");
  s.automaticBattle = true;
  for (const enemy of s.enemies) enemy.hp = 2;
  const [first, second, third] = s.enemies;
  expect(command(s, { type: "tapEnemy", id: first.id, now: 0 })).toBe("");
  expect(command(s, { type: "tapEnemy", id: second.id, now: 0 })).not.toBe("");
  run(s, 2);
  expect(command(s, { type: "tapEnemy", id: second.id, now: 299 })).not.toBe(
    "",
  );
  run(s, 1);
  expect(command(s, { type: "tapEnemy", id: first.id, now: 300 })).not.toBe("");
  expect(command(s, { type: "tapEnemy", id: second.id, now: 300 })).toBe("");
  run(s, 3);
  expect(command(s, { type: "tapEnemy", id: third.id, now: 600 })).toBe("");
  expect(s.result).toBe("won");
  expect(s.stats.tapKills).toBe(3);
  expect(s.stats.enemyKills.sprig).toBe(3);
  expect(s.stats.income.bounty).toBe("15");
  expect(stableWave(s)).toBe(0);
  expect(decode(encode(s, 0)).state.result).toBe("won");
});

it("予兆の途中で倒された敵は、保存・復元後も範囲攻撃を発動しない", () => {
  const s = initial();
  s.best = 50;
  expect(command(s, { type: "wave", wave: 51 })).toBe("");
  const enemy = s.enemies.find((e) => e.enemy === "spore")!;
  s.enemies = [Object.assign(enemy, { x: gate.x + 1, y: gate.y, hp: 1 })];
  tick(s);
  expect(enemy.windup).toMatchObject({ gate: true });
  const copy = decode(encode(s, 0)).state;
  expect(command(copy, { type: "tapEnemy", id: enemy.id, now: 0 })).toBe("");
  run(copy, 10);
  expect(copy.gateHP).toBe(gate.hp);
  expect(copy.result).toBe("won");
});

it("後半の味方は戦線で分散し、花の固定回復と星の割合回復が機能する", () => {
  const setup = (species: "fairy" | "queen") => {
    const s = initial();
    s.best = 80;
    s.frontierLevel = 6;
    s.lab.era = 3;
    expect(command(s, { type: "wave", wave: 81 })).toBe("");
    const enemy = s.enemies[0];
    s.enemies = [Object.assign(enemy, { x: 17, cool: 80 })];
    const target = newAlly(s, "turtle", 10, gate.y);
    target.hp = 1;
    const others = Array.from({ length: 6 }, () =>
      newAlly(s, "slime", 10, gate.y),
    );
    s.units = [target, newAlly(s, species, 10, gate.y), ...others];
    return { s, target, others };
  };
  const flower = setup("fairy");
  const star = setup("queen");
  tick(flower.s);
  tick(star.s);
  expect(flower.target.hp).toBe(
    1 + (supportRules.flowerBase + 3 * supportRules.flowerPerEra) * 64,
  );
  expect(star.target.hp).toBe(
    1 + Math.floor((maxAllyHP(star.s, "turtle") * supportRules.starHeal) / 100),
  );
  run(star.s, 6);
  expect(new Set(star.others.map((u) => u.y.toFixed(2))).size).toBeGreaterThan(
    3,
  );
});

it("パッシブと秘薬を離席の生産・研究へ一度ずつ適用する", () => {
  const s = initial();
  s.advanced = true;
  s.lab.scientist = true;
  s.best = 1000;
  s.renown.levels = { production: 50, research: 50 };
  s.shop.expires.harvest = 4000;
  s.shop.expires.wisdom = 4000;
  s.sortieStopped = true;
  command(s, { type: "plant", index: 0 });
  command(s, { type: "water", index: 0 });
  const start = s.plots[0].left;
  const result = resume(decode(encode(s, 1000)), 3000).save.state;
  expect(result.plots[0].left).toBe(start - 20);
  expect(result.lab.progress).toBe(8);
  expect(result.lab.researchRemainder).toBe(0);
});

it("後半の範囲攻撃では霧クラゲと泡ウミガメが重複なしで被害を抑える", () => {
  const attacked = (turtles: number, mists: number) => {
    const s = initial();
    s.best = 50;
    s.frontierLevel = 3;
    expect(command(s, { type: "wave", wave: 51 })).toBe("");
    const enemy = s.enemies.find((e) => e.enemy === "spore")!;
    s.enemies = [Object.assign(enemy, { x: 11.3, y: gate.y })];
    const ally = (species: Species, x: number) => {
      const u = newAlly(s, species, x, gate.y);
      u.id = Math.ceil(s.nextId / 7) * 7 + 3;
      s.nextId = u.id + 1;
      u.cool = 50;
      return u;
    };
    const front = ally("slime", 9.1);
    const beside = ally("slime", 9.2);
    s.units = [front, beside];
    const before = beside.hp;
    tick(s);
    expect(enemy.windup?.x).toBe(beside.x);
    run(s, 4);
    expect(beside.hp).toBe(before);
    for (let i = 0; i < turtles; i++) s.units.push(ally("turtle", gate.x));
    for (let i = 0; i < mists; i++) s.units.push(ally("mist", 9));
    enemy.x = beside.x;
    const secondaryBefore = front.hp;
    tick(s);
    expect(enemy.cool).toBe(32);
    run(s, 31);
    expect(enemy.cool).toBe(1);
    expect(enemy.windup).toBeUndefined();
    return before - beside.hp + secondaryBefore - front.hp;
  };
  const alone = attacked(0, 0);
  expect(attacked(1, 0)).toBeLessThan(alone);
  expect(attacked(0, 1)).toBeLessThan(alone);
  expect(attacked(2, 0)).toBe(attacked(1, 0));
  expect(attacked(0, 2)).toBe(attacked(0, 1));
});

import { mineRules } from "../src/content/mine";

it("初勝利で採掘所を解放し、移動・強化は進行を保存して撤去は未完了分を支払わない", () => {
  const s = initial();
  expect(command(s, { type: "build", tile: 18, kind: "mine" })).toContain(
    "初勝利",
  );
  grow(s);
  expect(harvest(s)).toBe("");
  finishBattle(s);
  expect(s.best).toBe(1);
  expect(command(s, { type: "build", tile: 18, kind: "mine" })).toBe("");
  expect(s.money).toBe("42");
  expect(s.sites.find((b) => b.tile === 18)?.mine?.cycle.left).toBe(200);
  run(s, 23);
  expect(command(s, { type: "move", tile: 18, to: 19 })).toBe("");
  expect(command(s, { type: "level", tile: 19 })).toBe("");
  const moved = s.sites.find((b) => b.tile === 19)!;
  expect(moved.level).toBe(2);
  expect(moved.mine?.cycle).toMatchObject({
    left: 177,
    gold: 2,
    duration: 200,
  });
  run(s, 177);
  expect(s.stats.income.mining).toBe("2");
  expect(moved.mine?.cycle).toMatchObject({ left: 160, gold: 3 });
  expect(command(s, { type: "remove", tile: 19 })).toBe("");
  run(s, 200);
  expect(s.stats.income.mining).toBe("2");
  expect(s.sites.some((b) => b.kind === "mine")).toBe(false);
});

it("無人の複数採掘所が残高0でもオンライン・オフラインで同じ収益を積む", () => {
  const s = initial();
  s.best = 1;
  s.money = "200";
  for (const tile of [18, 19])
    expect(command(s, { type: "build", tile, kind: "mine" })).toBe("");
  s.money = "0";
  s.awayWave = 0;
  run(s, 27);
  const result = resume(decode(encode(s, 1000)), 1000 + 373 * 200);
  expect(result.mining).toBe(8);
  expect(result.save.state.money).toBe("8");
  run(s, 373);
  expect(result.save.state).toEqual(s);
  const copied = decode(encode(result.save.state, result.save.savedAt));
  expect(resume(copied, result.save.savedAt).mining).toBe(0);
  expect(resume(copied, result.save.savedAt + 40000).mining).toBe(4);
});

it("旧採掘係は実費または初回価格で一度だけ補償し、住宅・採掘進捗を引き継ぐ", () => {
  const s = withHouse();
  s.best = 1;
  s.money = "500";
  s.awayWave = 0;
  for (const tile of [18, 19])
    expect(command(s, { type: "build", tile, kind: "mine" })).toBe("");
  for (let i = 0; i < 3; i++)
    expect(command(s, { type: "hire", job: "farmer" })).toBe("");
  run(s, 30);
  const legacy = JSON.parse(encode(s, 1000));
  legacy.version = 14;
  legacy.state.money = "0";
  const [recorded, unknown] = legacy.state.workers;
  recorded.job = unknown.job = "miner";
  recorded.hireCost = "34";
  const [active, idle] = legacy.state.sites.filter(
    (b: { mine?: object }) => b.mine,
  );
  active.mine.cycle.worker = recorded.id;
  delete idle.mine.cycle;
  const { state: migrated } = decode(JSON.stringify(legacy));
  expect(migrated.workers).toHaveLength(1);
  expect(residents(migrated)).toBe(1);
  expect(migrated.money).toBe("72");
  expect(migrated.stats.income.refund).toBe("72");
  expect(migrated.sites.find((b) => b.tile === 18)?.mine?.cycle).toEqual({
    left: 170,
    duration: 200,
    gold: 2,
  });
  expect(migrated.sites.find((b) => b.tile === 19)?.mine?.cycle.left).toBe(200);
  const again = decode(encode(migrated, 1000));
  expect(again.state.money).toBe("72");
  expect(again.state.stats.income.refund).toBe("72");
  const report = resume(again, 35000);
  expect(report.mining).toBe(2);
  expect(report.save.state.stats.income.mining).toBe("2");
  expect(command(migrated, { type: "hire", job: "farmer" })).toBe("");
});

it("採掘は生産パッシブと豊穣を共有し、富と討伐報酬パッシブは入金を増やさない", () => {
  const s = initial();
  s.best = 1000;
  s.awayWave = 0;
  s.renown.levels = { production: 50, bounty: 50 };
  s.shop.expires = { harvest: 100000, fortune: 100000 };
  expect(command(s, { type: "build", tile: 18, kind: "mine" })).toBe("");
  const copy = decode(encode(s, 1000));
  const ticks = mineRules.levels[0].ticks / 2;
  for (let i = 0; i < ticks; i++)
    tick(s, true, undefined, undefined, 1000 + i * 100);
  expect(s.stats.income.mining).toBe("2");
  expect(resume(copy, 1000 + ticks * 200).save.state.stats.income.mining).toBe(
    "2",
  );
});

it("同じ予算100 Gの序盤投資では採掘より戦闘で高い純収益を得られる", () => {
  const setup = () => {
    const s = initial();
    s.best = 1;
    s.money = "100";
    expect(command(s, { type: "build", tile: 33, kind: "house" })).toBe("");
    return s;
  };
  const mine = setup(),
    battle = setup();
  expect(command(mine, { type: "build", tile: 18, kind: "mine" })).toBe("");
  expect(command(mine, { type: "level", tile: 18 })).toBe("");
  expect(command(battle, { type: "hire", job: "farmer" })).toBe("");
  run(battle, 180);
  expect(battle.units.length).toBeGreaterThan(0);
  expect(
    command(battle, { type: "recovery", mode: "fallback", minimum: 1 }),
  ).toBe("");
  expect(command(battle, { type: "sortieMode", mode: "repeat" })).toBe("");
  expect(command(battle, { type: "wave", wave: 1 })).toBe("");
  run(mine, 1800);
  run(battle, 1620);
  expect(BigInt(mine.stats.income.mining)).toBeGreaterThan(0n);
  expect(
    BigInt(battle.stats.income.bounty) - BigInt(battle.stats.expense.seed),
  ).toBeGreaterThan(BigInt(mine.stats.income.mining));
});

import {
  allocations,
  invalidateAllocation,
  syncAllocation,
} from "../src/core/allocation";
import { activeCarts, residents, transitMaterials } from "../src/core/estate";

it("複数回収係は別々の素材を予約・運搬し、積載中の解雇と離席でも重複しない", () => {
  const s = withHouse();
  s.money = "300";
  s.stock = 60;
  s.awayWave = 0;
  expect(command(s, { type: "hireCollector" })).toBe("");
  expect(command(s, { type: "hireCollector" })).toBe("");
  expect(s.stats.expense.hire).toBe("88");
  const a = putDrop(s, 9),
    b = putDrop(s, 10);
  tick(s);
  expect(
    activeCarts(s)
      .map((c) => c.target)
      .sort(),
  ).toEqual([a, b].sort());
  const copy = decode(encode(s, 1000));
  let n = 0;
  while (transitMaterials(copy.state) < 2 && n++ < 120) tick(copy.state);
  expect(transitMaterials(copy.state)).toBe(2);
  expect(command(copy.state, { type: "fireCollector", index: 1 })).toBe("");
  expect(copy.state.stock).toBe(61);
  expect(transitMaterials(copy.state)).toBe(1);
  const away = resume(copy, 61000);
  expect(away.save.state.stock).toBe(62);
  expect(resume(copy, 61000).materials).toBe(0);
});

it("大口の予約が小口消費と自動販売を防ぎ、最低保管数に予約を含める", () => {
  const s = villageGame("pond");
  command(s, { type: "build", kind: "pond", tile: 19 });
  const large = s.sites.find((b) => b.tile === 18)!;
  const small = s.sites.find((b) => b.tile === 19)!;
  large.level = 3;
  large.batch!.fry = 4;
  small.batch!.fry = 1;
  expect(command(s, { type: "hire", job: "pond" })).toBe("");
  s.feed = 1;
  expect(command(s, { type: "tend", tile: 18 })).toBe("餌が足りません");
  expect(command(s, { type: "tend", tile: 19 })).toBe("餌が足りません");
  expect(
    command(s, {
      type: "saleSetting",
      material: "feed",
      enabled: true,
      minimum: 2,
    }),
  ).toBe("");
  s.feed = 9;
  tick(s);
  // Five are reserved across both facilities, leaving one lot of four.
  expect(s.feed).toBe(5);
  expect(s.stats.income.sale).toBe("1");
  expect(allocations(s).rows.get("site:18")?.granted).toBe(true);
  expect(command(s, { type: "tend", tile: 18 })).toBe("");
  expect(s.feed).toBe(1);
  expect(command(s, { type: "tend", tile: 18 })).toBeTruthy();
});

it("優先度は待ち時間で逆転し、供給不能や停止で保護予約を解放する", () => {
  const s = villageGame("pond");
  expect(command(s, { type: "build", kind: "pond", tile: 19 })).toBe("");
  const large = s.sites.find((b) => b.tile === 18)!;
  const small = s.sites.find((b) => b.tile === 19)!;
  large.level = 3;
  large.batch!.fry = 4;
  small.batch!.fry = 1;
  large.batch!.priority = "low";
  small.batch!.priority = "high";
  expect(command(s, { type: "hire", job: "pond" })).toBe("");
  s.feed = 1;
  s.clock = 150;
  s.logistics.queue = { "site:18": { since: 0 }, "site:19": { since: 150 } };
  syncAllocation(s);
  expect(allocations(s).rows.get("site:18")?.held.feed).toBe(1);
  expect(allocations(s).rows.get("site:19")?.granted).toBe(false);
  s.sortieStopped = true;
  invalidateAllocation(s);
  expect(allocations(s).rows.get("site:18")?.held.feed).toBeUndefined();
  expect(allocations(s).rows.get("site:19")?.granted).toBe(true);
  expect(command(s, { type: "pauseSite", tile: 18 })).toBe("");
  expect(allocations(s).rows.has("site:18")).toBe(false);
});

it("牧場の必要数だけ親を予約し、余剰と設定変更で解放した個体は停止中は門へ向かう", () => {
  const s = villageGame("ranch");
  expect(tendSite(s)).toBe("");
  s.sortieStopped = true;
  s.units.push(newAlly(s, "mash", 0, 7), newAlly(s, "mash", 0, 7));
  tick(s);
  expect(s.units.filter((u) => u.ranch === 18)).toHaveLength(1);
  expect(s.units.filter((u) => u.ranch === undefined)).toHaveLength(1);
  expect(command(s, { type: "parentMode", tile: 18, sendAll: true })).toBe("");
  run(s, 90);
  expect(s.units.every((u) => u.ranch === undefined && u.x === gate.x)).toBe(
    true,
  );
  expect(s.result).not.toBe("fight");
  expect(
    decode(encode(s, 0)).state.sites.find((b) => b.tile === 18)?.batch?.sendAll,
  ).toBe(true);
});

it("旧セーブの回収係と販売設定を引き継ぎ、新規は自動販売しない", () => {
  const s = withHouse();
  const old = JSON.parse(encode(s, 0));
  old.version = 12;
  delete old.state.logistics;
  delete old.state.extraCarts;
  old.state.collector = true;
  old.state.cart.load = 1;
  old.state.lab.auto = true;
  const copy = decode(JSON.stringify(old)).state;
  expect(activeCarts(copy)).toHaveLength(1);
  expect(transitMaterials(copy)).toBe(1);
  expect(copy.lab.auto).toBe(true);
  expect(copy.logistics.minimum.stock).toBe(10);
  expect(initial().lab.auto).toBe(false);
});

it("部分予約は余剰を他施設へ回し、入荷で更新して無進捗なら解除する", () => {
  const s = villageGame("pier");
  s.lab.era = 1;
  s.lab.scientist = true;
  s.souls.slime = 0;
  s.stock = 3;
  s.gear = 0;
  facility(s, "gear", 19);
  facility(s, "fairy", 17);
  expect(produceAt(s, 17)).toBeTruthy();
  expect(
    command(s, { type: "factoryPriority", tile: 17, priority: "high" }),
  ).toBe("");
  syncAllocation(s);
  expect(allocations(s).rows.get("site:17")?.held.stock).toBe(2);
  expect(allocations(s).rows.get("site:19")?.granted).toBe(true);
  s.souls.slime = 1;
  s.clock = 250;
  syncAllocation(s);
  expect(s.logistics.queue["site:17"].partial).toBe(250);
  s.clock = 300;
  syncAllocation(s);
  expect(allocations(s).rows.has("site:17")).toBe(false);
  expect(s.logistics.queue["site:17"]).toBeUndefined();
});

it("三つのモンスター生産施設は従来の時代で解放し、強化・移動・撤去できる", () => {
  const s = labGame();
  s.money = "5000";
  for (const [kind, era] of [
    ["altar", 1],
    ["workshop", 2],
    ["culture", 3],
  ] as const) {
    s.lab.era = era - 1;
    const build = { type: "build", kind, tile: 18 } as const;
    expect(command(s, build)).toContain("未解放");
    expect(command(s, { type: "hire", job: kind })).toContain("未解放");
    s.lab.era = era;
    expect(command(s, build)).toBe("");
    expect(command(s, { type: "level", tile: 18 })).toBe("");
    expect(command(s, { type: "move", tile: 18, to: 19 })).toBe("");
    expect(s.sites.find((b) => b.tile === 19)?.level).toBe(2);
    expect(command(s, { type: "remove", tile: 19 })).toBe("");
  }
});

it("30秒を超える分割入荷でも大口の召喚が素材を確保し、離席中も小口と並行して生産する", () => {
  const s = withHouse(labGame());
  s.money = "1000";
  s.lab.era = 3;
  s.lab.scientist = true;
  s.awayWave = 0;
  s.lab.parts = 1;
  s.lab.fluid = 1;
  s.stock = 0;
  s.souls.slime = 8;
  facility(s, "queen", 18);
  facility(s, "fairy", 19);
  expect(command(s, { type: "pauseFactory", tile: 19 })).toBe("");
  expect(
    command(s, { type: "factoryPriority", tile: 18, priority: "low" }),
  ).toBe("");
  expect(command(s, { type: "hire", job: "altar" })).toBe("");
  expect(
    command(s, {
      type: "saleSetting",
      material: "stock",
      enabled: true,
      minimum: 0,
    }),
  ).toBe("");
  run(s, 120);
  expect(command(s, { type: "pauseFactory", tile: 19 })).toBe("");
  expect(command(s, { type: "hire", job: "altar" })).toBe("");
  for (let i = 0; i < 3; i++) {
    s.stock++;
    const next = resume(decode(encode(s, 0)), 82_000).save.state;
    Object.assign(s, next);
    expect(s.stock).toBe(i + 1);
    expect(s.stats.produced.fairy).toBeUndefined();
  }
  s.stock += 6;
  const parallel = resume(decode(encode(s, 0)), 10_000).save.state;
  expect(
    parallel.sites.find((b) => b.tile === 18)?.factory?.cycle?.left,
  ).toBeGreaterThan(0);
  expect(
    parallel.sites.find((b) => b.tile === 19)?.factory?.cycle?.left,
  ).toBeGreaterThan(0);
  const done = resume(decode(encode(parallel, 0)), 20_000).save.state;
  expect(done.stats.produced).toMatchObject({ fairy: 1, queen: 1 });
  expect(done.stats.income.sale).toBe("6");
  expect(done.units.every((u) => u.ranch === undefined)).toBe(true);
});

it("加工場は容量不足の完成品を保持し、保存・移動後に空きができると一度だけ入庫する", () => {
  const s = labGame();
  s.lab.era = 3;
  s.lab.scientist = true;
  s.lab.parts = labRules.cap;
  facility(s, "parts", 18);
  expect(produceAt(s, 18)).toBe("");
  run(s, 30);
  const copy = decode(encode(s, 0)).state;
  expect(copy.sites.find((b) => b.tile === 18)?.factory?.cycle?.left).toBe(0);
  expect(
    command(copy, { type: "factoryRecipe", tile: 18, recipe: "fluid" }),
  ).toBeTruthy();
  expect(command(copy, { type: "remove", tile: 18 })).toBeTruthy();
  expect(command(copy, { type: "move", tile: 18, to: 19 })).toBe("");
  copy.lab.parts--;
  run(copy, 40);
  expect(copy.lab.parts).toBe(labRules.cap);
  expect(copy.stock).toBe(18);
  expect(copy.sites.find((b) => b.tile === 19)?.factory?.cycle).toBeUndefined();
});

it("旧セーブの餌・釣り具と上位加工の原価・進行を維持し、完成時に再消費しない", () => {
  const s = labGame();
  Object.assign(s, { feed: 7, gear: 13 });
  Object.assign(s.lab, { era: 2, scientist: true });
  facility(s, "parts", 18);
  expect(produceAt(s, 18)).toBe("");
  run(s, 12);
  const raw = JSON.parse(encode(s, 0));
  raw.version = 14;
  const copy = decode(JSON.stringify(raw)).state;
  expect(copy.sites.find((site) => site.tile === 18)?.factory).toMatchObject({
    recipe: "parts",
    cycle: { left: 18, duration: 30, cost: { stock: 2 } },
  });
  run(copy, 18);
  expect([copy.feed, copy.gear, copy.stock, copy.lab.parts]).toEqual([
    7, 13, 18, 1,
  ]);
});

it("里の加工場は無人で餌・釣り具を作り、強化・レシピ変更・明示停止を保存する", () => {
  const s = initial();
  s.money = "500";
  const build = { type: "build", kind: "processor", tile: 18 } as const;
  expect(command(s, build)).toContain("未解放");
  Object.assign(s, { advanced: true, best: 3, awayWave: 0, stock: 5 });
  expect(command(s, build)).toBe("");
  expect(command(s, { type: "hire", job: "processor" })).toContain("未解放");
  expect(
    command(s, { type: "factoryRecipe", tile: 18, recipe: "parts" }),
  ).toContain("未解放");
  tick(s);
  expect(s.stock).toBe(4);
  expect(command(s, { type: "pauseFactory", tile: 18 })).toBe("");
  run(s, 11);
  expect(s.feed).toBe(1);
  expect(command(s, { type: "level", tile: 18 })).toBe("");
  expect(command(s, { type: "move", tile: 18, to: 19 })).toBe("");
  expect(command(s, { type: "factoryRecipe", tile: 19, recipe: "gear" })).toBe(
    "",
  );
  const paused = resume(decode(encode(s, 0)), 40_000).save.state;
  expect([paused.stock, paused.gear]).toEqual([4, 0]);
  expect(command(paused, { type: "pauseFactory", tile: 19 })).toBe("");
  tick(paused);
  expect(
    paused.sites.find((site) => site.tile === 19)?.factory?.cycle?.left,
  ).toBe(5);
  run(paused, 20);
  expect([paused.stock, paused.gear]).toEqual([0, 4]);
  paused.stock = 1;
  run(paused, 6);
  expect([paused.stock, paused.gear]).toEqual([0, 5]);
});

it("並行加工は予約済み原料を守り、倉庫に入らない完成品は離席・保存をまたいで一度だけ納める", () => {
  const s = labGame();
  s.lab.era = 1;
  s.lab.scientist = true;
  s.awayWave = 0;
  s.money = "1200";
  s.stock = 6;
  s.feed = 59;
  facility(s, "feed", 18);
  facility(s, "feed", 19);
  facility(s, "fairy", 17);
  command(s, { type: "factoryPriority", tile: 17, priority: "high" });
  expect(produceAt(s, 17)).toBeTruthy();
  tick(s);
  expect(s.stock).toBe(4);
  expect(allocations(s).rows.get("site:17")?.held.stock).toBe(2);
  const copy = resume(decode(encode(s, 0)), 2400).save.state;
  expect(copy.feed).toBe(60);
  expect(copy.stock).toBe(4);
  expect(copy.sites.filter((b) => b.factory?.cycle?.left === 0)).toHaveLength(
    1,
  );
  const restored = decode(encode(copy, 0)).state;
  expect(command(restored, { type: "pauseFactory", tile: 18 })).toBe("");
  expect(command(restored, { type: "pauseFactory", tile: 19 })).toBe("");
  restored.feed--;
  run(restored, 12);
  expect(restored.feed).toBe(60);
  expect(restored.stock).toBe(4);
  expect(restored.sites.some((b) => b.factory?.cycle)).toBe(false);
});

it("中間素材を予約しながら原料を加工場へ回し、供給後に自動再開する", () => {
  const s = withHouse(labGame());
  s.money = "1000";
  s.lab.era = 2;
  s.lab.scientist = true;
  s.stock = 6;
  facility(s, "forge", 18);
  facility(s, "parts", 19);
  expect(command(s, { type: "hire", job: "workshop" })).toBe("");
  expect(command(s, { type: "hire", job: "processor" })).toBe("");
  s.awayWave = 0;
  const done = resume(decode(encode(s, 0)), 100_000).save.state;
  expect(done.stats.produced.forge).toBe(1);
  expect(done.stock).toBe(0);
  expect(done.lab.parts).toBe(0);
});

it("生産予約で売れる素材がないときも残高0の緊急種を使える", () => {
  const s = withHouse(labGame());
  s.money = "1000";
  s.lab.era = 1;
  s.lab.scientist = true;
  facility(s, "fairy", 18);
  expect(command(s, { type: "hire", job: "altar" })).toBe("");
  s.money = "0";
  s.stock = 1;
  s.souls.slime = 0;
  syncAllocation(s);
  expect(allocations(s).rows.get("site:18")?.held.stock).toBe(1);
  expect(command(s, { type: "sell" })).toBeTruthy();
  expect(command(s, { type: "plant", index: 0 })).toBe("");
  expect(s.plots[0].emergency).toBe(true);
  expect(s.stock).toBe(1);
});

it("Waveの手動選択とモード変更は停止フラグと次戦予約を維持する", () => {
  const s = initial();
  s.best = 3;
  s.wave = 3;
  s.result = "won";
  s.restart = 30;
  s.sortieMode = "advance";
  s.units.push(newAlly(s, "slime", gate.x, gate.y));
  expect(command(s, { type: "selectWave", wave: 2 })).toBe("");
  expect([s.wave, s.sortieMode, s.sortieStopped, s.restart]).toEqual([
    2,
    "advance",
    false,
    30,
  ]);
  expect(command(s, { type: "sortieMode", mode: "single" })).toBe("");
  expect([s.wave, s.sortieStopped, s.restart]).toEqual([2, false, 30]);
  run(s, 30);
  expect([s.result, s.wave]).toEqual(["fight", 2]);
  expect(command(s, { type: "stopSortie" })).toBe("");
  finishBattle(s);
  expect(command(s, { type: "selectWave", wave: 1 })).toBe("");
  expect(command(s, { type: "sortieMode", mode: "repeat" })).toBe("");
  expect([s.wave, s.sortieMode, s.sortieStopped, s.restart]).toEqual([
    1,
    "repeat",
    true,
    0,
  ]);
});

it("新規の初出撃は自動攻略。単発の設定は旧セーブから保持し、次Waveを選んで停止する", () => {
  const s = initial();
  expect(s.sortieMode).toBe("advance");
  grow(s);
  harvest(s);
  expect(s.sortieMode).toBe("advance");
  finishBattle(s);
  run(s, 30);
  expect([s.wave, s.result]).toEqual([2, "fight"]);

  const old = JSON.parse(encode(initial(), 0));
  old.state.sortieMode = "single";
  delete old.state.lastDefeatedWave;
  const single = decode(JSON.stringify(old)).state;
  grow(single);
  harvest(single);
  finishBattle(single);
  const copy = resume(decode(encode(single, 0)), 20000).save.state;
  expect([copy.wave, copy.result, copy.sortieMode, copy.sortieStopped]).toEqual(
    [2, "won", "single", true],
  );
});

it("生存個体は決着とWave切替で位置・HP・期限が変わらず、門へ歩く", () => {
  const s = initial();
  s.sortieMode = "single";
  expect(command(s, { type: "wave", wave: 1 })).toBe("");
  const u = newAlly(s, "slime", gate.x + 3, gate.y + 1);
  u.hp = 4;
  s.units.push(u);
  const before = [u.x, u.y, u.hp, u.expires];
  s.enemies = [];
  tick(s);
  expect(s.result).toBe("won");
  expect(Math.hypot(u.x - before[0]!, u.y - before[1]!)).toBeLessThanOrEqual(
    0.25,
  );
  expect([u.hp, u.expires]).toEqual(before.slice(2));
  const settled = [u.x, u.y, u.hp, u.expires];
  expect(command(s, { type: "selectWave", wave: 1 })).toBe("");
  expect([u.x, u.y, u.hp, u.expires]).toEqual(settled);
  tick(s);
  expect(u.x).toBeLessThan(settled[0]!);
  expect(Math.hypot(u.x - settled[0]!, u.y - settled[1]!)).toBeLessThanOrEqual(
    0.25,
  );
  expect(u.hp).toBe(4);
});

it("池と釣り場の手作業で素材不足でも予約を残さず、雇用後は補充で再開する", () => {
  for (const [method, reason] of [
    ["pond", "餌が足りません"],
    ["pier", "釣り具が足りません"],
  ] as const) {
    const s = villageGame(method);
    if (method === "pond") expect(tendSite(s)).toBe("");
    expect(tendSite(s)).toBe(reason);
    expect(
      s.sites.find((b) => b.tile === 18)?.batch?.requestUntil,
    ).toBeUndefined();
    expect(allocations(s).rows.has("site:18")).toBe(false);
    expect(command(s, { type: "hire", job: method })).toBe("");
    s.stock += 4;
    facility(s, method === "pond" ? "feed" : "gear", 19);
    run(s, 250);
    expect(
      s.stats.produced[method === "pond" ? "turtle" : "fin"],
    ).toBeGreaterThan(0);
  }
});

it("実績の既存受取を残し、達成済みレベルの未受取分だけを分類単位で受け取れる", () => {
  const s = initial();
  s.stats.produced.slime = 50;
  s.missionClaims = { "slime-ten:normal": true };
  const old = decode(encode(s, 0)).state;
  expect(command(old, { type: "claimMissions", series: "slime" })).toBe("");
  expect(old.stats.income.mission).toBe("35");
  expect(old.shop.medals).toBe(6);
  expect(old.missionClaims["first-slime:normal"]).toBeUndefined();
  expect(old.missionClaims["slime-3:special"]).toBe(true);
  const copy = decode(encode(old, 0)).state;
  expect(command(copy, { type: "claimMissions", series: "slime" })).not.toBe(
    "",
  );
  expect(copy.missionClaims).toEqual(old.missionClaims);
});

it("里の等倍攻撃は継続研究を反映し、岩イノシシの実戦の初撃と一致する", () => {
  const s = initial();
  Object.assign(s, { best: 30, frontierLevel: 2 });
  s.units.push(newAlly(s, "boar", gate.x, gate.y));
  expect(allyAttack(s, "boar")).toBe(36);
  expect(command(s, { type: "wave", wave: 31 })).toBe("");
  const enemy = s.enemies[0];
  enemy.x = gate.x;
  const hp = enemy.hp;
  tick(s);
  expect(hp - enemy.hp).toBe(36);
});

it("個別HPの飽和は研究を止めず、全能力の飽和後は費用を消費しない", () => {
  const s = labGame();
  Object.assign(s.lab, { scientist: true, era: 3, points: 5 });
  s.best = 550;
  s.frontierLevel = 46;
  expect(maxAllyHP(s, "turtle")).toBe(maxWave);
  s.money = frontierCost(s).toString();
  expect(command(s, { type: "frontierStudy" })).toBe("");
  expect(s.frontierLevel).toBe(47);

  for (const level of [53, 70, 1_000_000]) {
    s.frontierLevel = level;
    s.money = level === 53 ? frontierCost(s).toString() : "100";
    s.lab.points = 5;
    const original = encode(s, 0);
    const loaded = decode(original).state;
    expect(loaded.frontierLevel).toBe(level);
    expect(command(loaded, { type: "frontierStudy" })).toMatch(/上限/);
    expect(encode(loaded, 0)).toBe(encode(decode(original).state, 0));
  }
});

it("復帰の補充待ちは150ゲーム秒で警告し、離席でも設定と待機の最大数を保持する", () => {
  const s = initial();
  Object.assign(s, { best: 3, wave: 4, result: "lost", gateHP: 0, restart: 1 });
  expect(command(s, { type: "recovery", mode: "fallback", minimum: 100 })).toBe(
    "",
  );
  const legacy = encode(s, 0);
  expect(decode(legacy).state.recoveryWait).toBeUndefined();
  s.units.push(newAlly(s, "slime", gate.x, gate.y));
  const parent = newAlly(s, "mash", 2, 2);
  parent.ranch = 18;
  s.units.push(parent);
  s.held.push(newAlly(s, "mash", 3, 3));
  expect(sortieCount(s)).toBe(1);
  s.units.pop();
  s.held.pop();
  run(s, 1499);
  expect(s.recoveryWait).toEqual({ ticks: 1499, peak: 1 });
  const saved = decode(encode(s, 0)).state;
  tick(saved);
  expect(saved.recoveryWait).toEqual({ ticks: 1500, peak: 1 });
  const report = resume(decode(legacy), 310_000);
  expect(report.recoveryDelay).toEqual({ minimum: 100, peak: 0 });
  expect(report.save.state.recovery.minimum).toBe(100);
  expect(command(saved, { type: "stopSortie" })).toBe("");
  tick(saved);
  expect(saved.recoveryWait).toBeUndefined();
  expect(saved.recovery.minimum).toBe(100);
});

it("手動で育てた初期4体は初出撃から50 tick以内で勝利する", () => {
  const s = initial();
  command(s, { type: "sortieMode", mode: "single" });
  for (const type of ["plant", "water"] as const)
    for (let index = 0; index < 4; index++)
      expect(command(s, { type, index })).toBe("");
  run(s, farm.grow);
  for (let index = 0; index < 4; index++) expect(harvest(s, index)).toBe("");
  finishBattle(s, 50);
  expect(s.result).toBe("won");
});

it("素材ゼロの基礎加工の予約は再利用でき、入荷後に同じ順序で再開する", () => {
  const s = labGame();
  s.money = "1000";
  s.stock = 0;
  facility(s, "feed", 18);
  facility(s, "gear", 19);
  tick(s, true);
  const queue = structuredClone(s.logistics.queue);
  expect(Object.keys(queue)).toHaveLength(2);
  for (let i = 0; i < 350; i++) tick(s, true);
  expect(s.logistics.queue).toEqual(queue);
  const cold = decode(encode(s, 0)).state;
  for (const game of [s, cold]) {
    game.stock = 1;
    for (let i = 0; i < 11; i++) tick(game, true);
    expect([game.stock, game.feed, game.gear]).toEqual([0, 1, 0]);
  }
  expect(JSON.parse(encode(s, 0))).toEqual(JSON.parse(encode(cold, 0)));
});

it("前面の時計は不規則なフレームと処理予算で生じた未処理tickを繰り越す", () => {
  const clock = new ForegroundClock();
  clock.reset(0, 0, 10_000);
  const ran: number[] = [];
  const run = (at: number) => ran.push(at);
  expect(clock.observe(40, 10_040)).toBe(0);
  expect(clock.drain(10_040, run, () => 0)).toBe(40);
  expect(clock.observe(1_150, 11_150)).toBe(0);
  expect(clock.drain(11_150, run, () => 0)).toBe(100);
  expect(ran).toHaveLength(8);
  expect(clock.pendingMs).toBe(350);
  let workTime = 0;
  clock.drain(11_150, run, () => (workTime += 7));
  expect(ran).toHaveLength(9);
  expect(clock.drain(11_150, run, () => 0)).toBe(50);
  expect(ran).toEqual(Array.from({ length: 11 }, (_, i) => 10_100 + i * 100));
  expect(clock.observe(1_200, 31_200)).toBe(20_000);
  expect(clock.pendingMs).toBe(100);
  expect(clock.observe(1_220, 11_220)).toBe(0);
  expect(clock.observe(1_240, 31_240)).toBe(0);
  expect(clock.pendingMs).toBe(140);
});

it("保存された前面時間は生産・NPC・戦闘・研究を通常効率で進め、離席収益を重複させない", () => {
  const s = initial();
  Object.assign(s, { advanced: true, money: "900", stock: 20, best: 1 });
  s.lab.scientist = true;
  s.lab.progress = 20;
  s.awayWave = 1;
  expect(command(s, { type: "build", kind: "house", tile: 33 })).toBe("");
  expect(command(s, { type: "hire", job: "farmer" })).toBe("");
  expect(command(s, { type: "build", kind: "processor", tile: 18 })).toBe("");
  for (let i = 0; i < 4; i++) s.units.push(newAlly(s, "slime", gate.x, gate.y));
  expect(command(s, { type: "wave", wave: 1 })).toBe("");
  const at = 16_000;
  s.shop.expires.wisdom = at - 2_700;
  const original = encode(s, at, 6_050);
  const expected = decode(original).state;
  for (let i = 0; i < 60; i++)
    tick(expected, false, undefined, undefined, at - 6_050 + (i + 1) * 100);
  const frontOnly = resume(decode(original), at);
  expect(frontOnly.save.state).toEqual(expected);
  expect(frontOnly.save.foregroundMs).toBe(50);
  expect(frontOnly.points).toBe(0);
  expect(frontOnly.gold).toBe(0);
  const imported = resume(
    decode(encode(s, at + 40_000, 6_050, at)),
    at + 40_000,
  );
  expect(imported.save.state).toEqual(expected);
  expect(imported.save.foregroundAt).toBeUndefined();
  const away = resume(decode(original), at + 15_000);
  const reference = resume(decode(encode(expected, at, 50)), at + 15_000);
  expect(away).toEqual(reference);
  expect(away.steps).toBe(75);
  expect(away.points).toBe(1);
  const again = resume(
    decode(encode(away.save.state, away.save.savedAt, 50)),
    away.save.savedAt,
  );
  expect(again.save).toEqual(away.save);
  expect(again.points).toBe(0);
  expect(again.gold).toBe(0);
});
