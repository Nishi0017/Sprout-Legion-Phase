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
