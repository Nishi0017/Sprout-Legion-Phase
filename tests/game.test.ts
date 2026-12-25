import { enemyKind } from "../src/content/enemies";
import { frontierCost } from "../src/core/frontier";
import { visibleAllies } from "../src/rendering/visibleAllies";
import { lifetimeTicks, newAlly } from "../src/core/allies";
import { labRules, research as eraResearch } from "../src/content/life";
import { it, expect } from "vitest";
import { initial, tick, command, rescue, type State } from "../src/core/game";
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
  expect([s.wave, s.money, s.best]).toEqual([1, "15", 2]);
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
  expect(saved.state.units[0].expires).toBe(deadline);
  const after = resume(saved, 200).save.state;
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
  const after = resume(decode(encode(loaded, 0)), 120000).save.state;
  expect(after.units.map((unit) => unit.id)).toEqual([mash.id, veteran.id]);
  const later = resume(decode(encode(after, 120000)), 180000).save.state;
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

it("倉庫満杯なら手動・台車の回収を停止し、売却で再開する", () => {
  const s = withHouse();
  const material = putDrop(s, 13);
  const soul = putDrop(s, 14, "slime");
  run(s, 2);
  expect(s.cart.field).toBeNull();
  expect(command(s, { type: "hireCollector" })).toBe("");
  run(s, 2);
  expect(s.cart.field?.x).toBeGreaterThan(7);
  s.stock = stockLimit(s);
  expect(pick(s, material)).toContain("満杯");
  expect(pick(s, soul)).toContain("満杯");
  run(s, 10);
  expect(s.cart.field).toBeNull();
  expect(s.drops).toHaveLength(2);
  expect(command(s, { type: "sell" })).toBe("");
  expect(s.money).toBe("70");
  expect(s.drops).toHaveLength(2);
  run(s, 350);
  expect([s.stock, s.souls.slime, s.drops.length]).toEqual([1, 1, 0]);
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
it("満杯まで農作業・戦闘を同時進行し、長期離席後も復元可能", () => {
  const s = staffed();
  s.collector = true;
  s.best = 1;
  s.sortieMode = "repeat";
  const result = resume(decode(encode(s, 0)), 86400000);
  const restored = decode(encode(result.save.state, 86400000)).state;
  expect(result.materials).toBe(30);
  expect(restored.stock).toBe(30);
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
  expect(tendSite(s)).toContain("餌不足");
  s.stock = 1;
  command(s, { type: "craft", item: "feed" });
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
  expect(command(s, { type: "craft", item: "feed" })).toBeTruthy();
  s.stock = 1;
  command(s, { type: "craft", item: "feed" });
  run(s, 212);
  expect(s.units.map((u) => u.crop)).toEqual(["turtle", "turtle"]);
  expect(s.feed).toBe(2);
  expect(s.stats.produced.turtle).toBe(2);
  expect(s.stats.expense.seed).toBe("4");
});
it("釣りは中断・再開で抽選が変化せず、希少種・通常種を再現", () => {
  const s = villageGame("pier");
  expect(tendSite(s)).toContain("釣具不足");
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
  s.stock = 1;
  command(s, { type: "craft", item: "gear" });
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
  resume(save, totalResearch * labRules.period * 200);
  expect(s.lab.points).toBe(totalResearch);
  for (let i = 0; i < 3; i++) expect(task(s, "study")).toBe("");
  expect(s.lab.points).toBe(0);
  expect(task(s, "study")).toBeTruthy();
});
it("魂と素材だけで召喚し、保存を挟んでも二重消費・出撃がない", () => {
  const s = labGame();
  Object.assign(s.lab, { scientist: true, era: 1 });
  s.souls.slime = 1;
  expect(task(s, "fairy")).toBeTruthy();
  expect(s.stock).toBe(20);
  s.souls.slime++;
  expect(task(s, "fairy")).toBe("");
  expect(task(s, "fairy")).toBeTruthy();
  expect([s.stock, s.souls.slime]).toEqual([18, 0]);
  run(s, 25);
  const copy = decode(encode(s, 0)).state;
  expect(task(copy, "collect")).toBeTruthy();
  run(copy, 30);
  expect(task(copy, "collect")).toBe("");
  expect(task(copy, "collect")).toBeTruthy();
  expect(copy.units.map((u) => u.crop)).toEqual(["fairy"]);
  expect(copy.result).toBe("idle");
  expect(command(copy, { type: "wave", wave: copy.wave })).toBe("");
  expect(copy.stats.produced).toEqual({ fairy: 1 });
  expect(copy.souls.fairy).toBe(0);
});
it("加工・培養・上位召喚の収支と自動売却の残量", () => {
  const s = labGame();
  Object.assign(s.lab, { scientist: true, era: 3 });
  s.souls.slime = 6;
  command(s, { type: "reserve", index: 0, crop: "slime", count: 4 });
  for (let i = 0; i < 4; i++) {
    grow(s);
    harvest(s);
  }
  expect(task(s, "mist")).toBeTruthy();
  for (const k of ["fluid", "fluid", "parts", "mist"] as const)
    expect(task(s, k)).toBe("");
  run(s, 60);
  expect(task(s, "collect")).toBe("");
  expect(task(s, "queen")).toBe("");
  expect([
    s.stock,
    s.souls.slime,
    s.held.length,
    s.lab.parts,
    s.lab.fluid,
  ]).toEqual([7, 1, 4, 0, 0]);
  s.stock = 25;
  const gold = Number(s.money);
  task(s, "auto");
  run(s, 2);
  expect(s.stock).toBe(10);
  expect(Number(s.money)).toBe(gold + 15 * economy.sale);
  expect(s.stats.income.sale).toBe(String(15 * economy.sale));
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
  expect(u.hp).toBe(slime.hp - 1);
});

it("製造品は軍団が多くても出撃でき、受け取りから寿命を数える", () => {
  const s = labGame();
  Object.assign(s.lab, { scientist: true, era: 2 });
  expect(task(s, "parts")).toBe("");
  expect(task(s, "parts")).toBe("");
  expect(task(s, "forge")).toBe("");
  const after = resume(decode(encode(s, 0)), 16000).save.state;
  expect(after.lab.left).toBe(0);
  after.units = Array.from({ length: 50 }, () => newAlly(after, "slime", 3, 3));
  expect(task(after, "collect")).toBe("");
  expect(after.units.at(-1)).toMatchObject({
    crop: "forge",
    expires: after.clock + lifetimeTicks(after, "forge"),
  });
  expect(after.units).toHaveLength(51);
  expect(task(after, "collect")).toBeTruthy();
  expect(after.stock).toBe(14);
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
  expect(command(s, { type: "hireCollector" })).toBeTruthy();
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
  expect(task(s, "queen")).toContain("魂");
  s.souls.slime++;
  expect(requirements.every((need) => missingAmount(s, need) === 0)).toBe(true);
  expect(task(s, "queen")).toBe("");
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
  expect(s.stats.income).toEqual({ bounty: "15", bonus: "10", sale: "0" });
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

it("初回は単発。過去Waveへ切り替え、停止予約を保存しても次戦は始まらない", () => {
  const s = initial();
  grow(s);
  harvest(s);
  finishBattle(s);
  run(s, 35);
  expect([s.result, s.wave, s.restart]).toEqual(["won", 1, 0]);
  expect(command(s, { type: "selectWave", wave: 1 })).toBe("");
  expect(s.sortieMode).toBe("repeat");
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
  expect(command(s, { type: "fireCollector" })).toBe("");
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
  const events: number[] = [];
  tick(s, false, (event) => {
    if (event.kind === "damage" && event.radius) events.push(event.radius);
  });
  expect(events).toEqual([1.55]);
  expect(s.units.map((unit) => unit.id)).toEqual([apart.id, marching.id]);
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
    for (const mixed of [false, true]) {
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
      expect(s.result).toBe(mixed ? "won" : "lost");
    }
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
  expect(play(40, 1)[0]).toBe("lost");
  expect(play(40, 3)).toEqual(["won", 28, 4]);
  expect(play(50, 3)[0]).toBe("lost");
  expect(play(50, 3, 2)).toEqual(["won", 28, 4]);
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
  s.stock = 5;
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
