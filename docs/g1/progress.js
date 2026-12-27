import { appendFileSync, writeFileSync } from "node:fs";
import { command, initial, tick, stableWave } from "../../src/core/game";
import { hasSkill } from "../../src/core/skills";
import { encode, decode } from "../../src/persistence/save";
import { resume } from "../../src/persistence/away";
import { achievements } from "../../src/content/missions";

const total = (values) =>
  Object.values(values).reduce((a, b) => a + BigInt(b), 0n);
function row(file, data) {
  appendFileSync(file, Object.values(data).join(",") + "\n");
}
function start(file, header) {
  writeFileSync(file, header + "\n");
}
function must(s, action) {
  const error = command(s, action);
  if (error) throw Error(JSON.stringify(action) + error);
}
function openGame() {
  const s = initial();
  for (const type of ["plant", "water", "harvest"]) {
    for (let index = 0; index < 4; index++) must(s, { type, index });
    for (let i = 0; i < 20; i++) tick(s);
    if (type === "water")
      while (s.plots.some((p) => p.stage !== "ready")) tick(s);
  }
  while (!s.best && s.clock < 1000) tick(s);
  if (!s.best) throw Error("opening");
  return s;
}

function overnight() {
  const s = openGame();
  must(s, { type: "build", kind: "house", tile: 33 });
  must(s, { type: "hire", job: "farmer" });
  while (s.best < 3 && s.clock < 1000) tick(s);
  must(s, { type: "sortieMode", mode: "repeat" });
  must(s, { type: "away", wave: 3 });
  while (s.clock < 6000) tick(s);
  const saved = encode(s, 0);
  start(
    "away.csv",
    "mode,hours,netG,wins,defeats,kills,produced,losses,discarded,stableWave,elapsedMs,saveBytes",
  );
  const live = decode(saved).state;
  let wins = 0,
    defeats = 0;
  const begin = performance.now();
  for (const hours of [1, 8, 24]) {
    while (live.clock < s.clock + hours * 36000) {
      const fighting = live.result === "fight";
      tick(live);
      if (fighting && live.result === "won") wins++;
      if (fighting && live.result === "lost") defeats++;
    }
    row("away.csv", [
      "online",
      hours,
      BigInt(live.money) - BigInt(s.money),
      wins,
      defeats,
      total(live.stats.kills) - total(s.stats.kills),
      total(live.stats.produced) - total(s.stats.produced),
      live.fallen - s.fallen,
      live.discardedMaterials - s.discardedMaterials,
      stableWave(live),
      Math.round(performance.now() - begin),
      Buffer.byteLength(encode(live, 0)),
    ]);
  }
  for (const hours of [1, 8, 24]) {
    const copy = decode(saved);
    const time = performance.now();
    const r = resume(copy, hours * 3600000);
    row("away.csv", [
      "away",
      hours,
      r.gold,
      r.wins,
      r.defeats,
      r.kills,
      r.produced,
      r.losses,
      r.discarded,
      stableWave(copy.state),
      Math.round(performance.now() - time),
      Buffer.byteLength(encode(copy.state, 0)),
    ]);
  }
}

function campaign(mode) {
  const s = openGame();
  const mark = (id) =>
    row("events.csv", [mode, s.clock / 10, id, s.best, s.money]);
  mark("win");
  const mine = mode === "mine",
    mixed = mode === "mixed" || mode === "balanced" || mode === "reward";
  const research =
    mode === "research" || mode === "balanced" || mode === "reward";
  if (mine) {
    must(s, { type: "stopSortie" });
    must(s, { type: "build", kind: "mine", tile: 18 });
    must(s, { type: "level", tile: 18 });
  } else {
    must(s, { type: "build", kind: "house", tile: 33 });
    must(s, { type: "hire", job: "farmer" });
    mark("farmer");
    if (mode === "idle") must(s, { type: "sortieMode", mode: "repeat" });
  }
  let losses = 0,
    wins = 0;
  const milestones = new Set();
  const act = (a, id) => {
    if (!command(s, a)) {
      mark(id);
      return true;
    }
    return false;
  };
  const unlock = (id) =>
    hasSkill(s, id) || act({ type: "unlockSkill", id }, id);
  function manage() {
    if (mode === "idle" || mode === "mine") return;
    if (mode === "reward" && s.clock % 100 === 0)
      command(s, { type: "claimMissions" });
    if (research) {
      if (unlock("village")) {
        if (!s.lab.scientist && Number(s.money) >= 140)
          act({ type: "lab", task: "hire" }, "scientist");
        if (s.lab.scientist && s.lab.era < 3)
          act({ type: "lab", task: "study" }, "era" + (s.lab.era + 1));
        if (
          s.lab.era === 3 &&
          unlock("frontier") &&
          s.lab.points >= 5 &&
          BigInt(s.money) > 4000n * 12n ** BigInt(s.frontierLevel) + 100n
        )
          act({ type: "frontierStudy" }, "frontier" + (s.frontierLevel + 1));
      }
    }
    if (s.workers.length < 3 && BigInt(s.money) > 220n)
      act({ type: "hire", job: "farmer" }, "farmer");
    if (mixed && BigInt(s.money) > 150n) {
      for (const [crop, index] of [
        ["thorn", 1],
        ["mash", 2],
      ]) {
        if (unlock(crop) && s.plots[index].plan !== crop)
          act({ type: "planBeds", indices: [index], crop }, "plant-" + crop);
      }
      if (
        (mode === "balanced" || mode === "reward") &&
        !s.sites.some((b) => b.mine)
      )
        act({ type: "build", kind: "mine", tile: 18 }, "mine");
    }
    if (s.power < 3 && BigInt(s.money) > 100n * 6n ** BigInt(s.power) + 100n)
      act({ type: "upgrade", key: "power" }, "power");
    if (
      s.sortieMode === "repeat" &&
      s.result === "won" &&
      s.units.length >= 8
    ) {
      must(s, { type: "sortieMode", mode: "advance" });
      must(s, { type: "wave", wave: s.best + 1 });
    }
  }
  for (; s.clock < 216000;) {
    if (s.clock % 20 === 0) manage();
    const best = s.best,
      fighting = s.result === "fight";
    tick(s);
    if (s.best > best) mark("wave");
    if (fighting && s.result === "won") wins++;
    if (fighting && s.result === "lost") losses++;
    for (const [key, a] of Object.entries(achievements)) {
      if (milestones.has(key)) continue;
      const count = a.count(s);
      for (const level of a.levels) {
        if (level.goal > count) break;
        if (milestones.has(level.id)) continue;
        milestones.add(level.id);
        mark(level.id);
        if (level === a.levels.at(-1)) milestones.add(key);
      }
    }
    if ([6000, 18000, 36000, 72000, 108000, 144000, 216000].includes(s.clock)) {
      if (
        BigInt(s.money) !==
        50n + total(s.stats.income) - total(s.stats.expense)
      )
        throw Error("ledger");
      const snapshot = encode(s, 0);
      if (decode(snapshot).state.money !== s.money) throw Error("save");
      row("growth.csv", [
        mode,
        s.clock / 600,
        s.best,
        s.wave,
        stableWave(s),
        s.money,
        total(s.stats.income),
        total(s.stats.expense),
        s.stats.expense.seed,
        s.stats.expense.research,
        s.stats.income.mining,
        s.lab.era,
        s.frontierLevel,
        wins,
        losses,
        s.fallen,
        s.units.length,
        total(s.stats.produced),
        s.discardedMaterials,
        Buffer.byteLength(snapshot),
      ]);
    }
  }
}
if (process.argv[2] === "away") overnight();
else {
  start("events.csv", "mode,seconds,event,best,balanceG");
  start(
    "growth.csv",
    "mode,minutes,best,wave,stableWave,balanceG,incomeG,expenseG,seedG,researchG,miningG,era,frontier,winsAfterFirst,defeats,fallen,army,produced,discarded,saveBytes",
  );
  for (const mode of [
    "battle",
    "mine",
    "research",
    "mixed",
    "balanced",
    "idle",
    "reward",
  ])
    campaign(mode);
}
