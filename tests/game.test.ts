import { it, expect } from "vitest";
import { initial, tick, command, rescue, type State } from "../src/core/game";
import { farm, slime, gate, waves } from "../src/content/rules";
function run(s: State, n: number) {
  for (let i = 0; i < n; i++) tick(s);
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
  run(s, 200);
  expect([s.result, s.best, s.money]).toEqual(["won", 1, "74"]);
  const hp = s.units[0].hp;
  expect(hp).toBeLessThan(slime.hp);
  run(s, 100);
  expect(s.money).toBe("74");
  command(s, { type: "wave", wave: 1 });
  expect(s.units[0].hp).toBe(hp);
  run(s, 500);
  expect([s.result, s.money]).toEqual(["lost", "84"]);
  grow(s);
  harvest(s);
  run(s, 200);
  expect([s.result, s.money]).toEqual(["won", "98"]);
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
  run(s, 180);
  expect([s.wave, s.money, s.best]).toEqual([1, "15", 2]);
});
it("満員なら畑を残し、死亡時に待機列の先頭が補充される", () => {
  const s = initial();
  for (let i = 0; i < farm.active + farm.queue; i++) {
    s.plots[0].stage = "ready";
    expect(harvest(s)).toBe("");
  }
  s.plots[0].stage = "ready";
  expect(harvest(s)).toBeTruthy();
  expect(s.plots[0].stage).toBe("ready");
  expect(s.units).toHaveLength(12);
  expect(s.queue).toHaveLength(20);
  const id = s.queue[0].id;
  s.units[0].x = s.enemies[0].x;
  s.units[0].hp = 1;
  tick(s);
  expect(s.units.at(-1)?.id).toBe(id);
  expect(s.queue).toHaveLength(19);
});
it("Waveの飛び級・戦闘中の切替禁止、全3戦勝利と自動周回", () => {
  const s = initial();
  expect(command(s, { type: "wave", wave: 2 })).toBeTruthy();
  for (let i = 0; i < 4; i++) grow(s, i);
  for (let i = 0; i < 4; i++) harvest(s, i);
  expect(command(s, { type: "wave", wave: 1 })).toBeTruthy();
  for (let wave = 1; wave <= waves.length; wave++) {
    if (wave > 1) command(s, { type: "wave", wave });
    run(s, 240);
    expect(s.best).toBe(wave);
  }
  command(s, { type: "repeat" });
  run(s, 26);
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
function staffed() {
  const s = initial();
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
  const s = initial();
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
  command(s, { type: "research", crop: "mash" });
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
  for (const [i, crop] of (["thorn", "mash"] as const).entries()) {
    command(s, { type: "research", crop });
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
  expect(s.units[0].hp).toBe(8);
  expect(s.units[1].hp).toBeLessThan(36);
});
it("30分の自動栽培・出撃・Wave周回", () => {
  const s = staffed();
  command(s, { type: "repeat" });
  let costs = 0;
  for (let m = 1; m <= 30; m++) {
    let spent = 0;
    const start = Number(s.money);
    for (let i = 0; i < 600; i++) {
      const stages = s.plots.map((p) => p.stage);
      tick(s);
      spent += s.plots.filter(
        (p, i) => stages[i] === "empty" && p.stage === "seed",
      ).length;
      if (Number(s.money) < 0 || s.units.length > 12 || s.queue.length > 20)
        throw Error("経済・容量違反");
    }
    costs += spent;
    if (m % 10 === 0)
      console.log(m, s.money, s.units.length, s.queue.length, costs, spent);
    expect(Number(s.money)).toBeGreaterThan(start);
  }
  expect(s.best).toBe(1);
  expect(costs).toBeGreaterThan(100);
});
it("係の作業中に出撃枠が埋まったら収穫を保留して再開", () => {
  const s = staffed();
  s.plots[0].stage = "ready";
  run(s, 11);
  expect(s.workers[2].work).toBeGreaterThan(0);
  for (let i = 0; i < farm.active + farm.queue; i++) {
    s.plots[1].stage = "ready";
    expect(harvest(s, 1)).toBe("");
  }
  run(s, housing.workTicks);
  expect(s.plots[0].stage).toBe("ready");
  expect(s.queue.length).toBe(farm.queue);
  s.queue.shift();
  run(s, housing.workTicks + 1);
  expect(s.plots[0].stage).not.toBe("ready");
  expect(s.queue.length).toBe(farm.queue);
});
it("緊急種は高価な指定を変更せずスライムを1体だけ生産する", () => {
  const s = staffed();
  s.money = "80";
  command(s, { type: "research", crop: "thorn" });
  command(s, { type: "plan", from: 0, to: 3, crop: "thorn" });
  run(s, 120);
  expect(s.units.map((u) => u.crop)).toEqual(["slime"]);
  expect(s.plots.every((p) => p.plan === "thorn")).toBe(true);
});
