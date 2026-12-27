import { writeFileSync, appendFileSync } from "node:fs";
import { initial, command, tick, stableWave } from "../../src/core/game";
import { newAlly } from "../../src/core/allies";
import { gate, fighters, waveDefinition } from "../../src/content/rules";
import { encode, decode } from "../../src/persistence/save";
import { resume } from "../../src/persistence/away";
import { transitMaterials } from "../../src/core/estate";
import { maxAllyHP } from "../../src/core/frontier";
function must(s, a) {
  const error = command(s, a);
  if (error) throw Error(JSON.stringify(a) + error);
}
function table(name, columns) {
  writeFileSync(name, columns + "\n");
  return (...row) => appendFileSync(name, row.join(",") + "\n");
}
function units(s, count, species) {
  for (let i = 0; i < count; i++)
    s.units.push(newAlly(s, species[i % species.length], gate.x, gate.y));
}
const mix = ["turtle", "thorn", "thorn", "koi", "mash", "slime", "fairy"];
const battle = table(
  "battle.csv",
  "wave,army,size,frontier,variant,element,enemyCount,enemyHPsum,outcome,seconds,fallen,gateHP,kills,taps",
);
function encounter(wave, army, size, level, variant = "base") {
  const s = initial();
  Object.assign(s, {
    best: wave - 1,
    advanced: true,
    power: 3,
    frontierLevel: level,
  });
  Object.assign(s.lab, { era: 3, scientist: true });
  if (variant === "attack10") s.renown.levels.attack = 10;
  if (variant === "hp10") s.renown.levels.hp = 10;
  if (variant === "tap5") s.renown.tapLevel = 5;
  if (variant === "courage") s.shop.expires.courage = 600000;
  const group =
    army === "mix"
      ? mix
      : army === "support"
        ? ["turtle", "thorn", "thorn", "koi", "fairy", "forge", "mist"]
        : [army];
  units(s, size, group);
  must(s, { type: "wave", wave });
  const hp = s.enemies.reduce((sum, e) => sum + BigInt(e.hp), 0n);
  let taps = 0;
  while (s.result === "fight" && s.clock < 900) {
    if (variant.startsWith("tap") && s.clock % 3 === 0) {
      must(s, { type: "tapEnemy", id: s.enemies[0].id, now: s.clock * 100 });
      taps++;
    }
    tick(s, false, undefined, undefined, s.clock * 100);
  }
  const def = waveDefinition(wave);
  battle(
    wave,
    army,
    size,
    level,
    variant,
    def.element,
    def.count,
    hp,
    s.result,
    s.clock / 10,
    s.fallen,
    s.gateHP,
    Object.values(s.stats.kills).reduce((a, b) => a + b, 0) + s.stats.tapKills,
    taps,
  );
}
for (let wave = 1; wave <= 60; wave++)
  for (const army of ["slime", "mix", "support"]) encounter(wave, army, 14, 0);
for (const wave of [20, 22, 25, 30, 31, 41, 51, 100, 151, 241, 332]) {
  for (const level of [0, 1, 2, 3, 6, 9, 15, 20, 26]) {
    for (const army of ["slime", "mix", "support"])
      encounter(wave, army, 14, level);
  }
}
for (const army of Object.keys(fighters)) {
  for (const wave of [14, 15, 16, 20, 22, 25, 30, 31, 41])
    encounter(wave, army, 12, 0);
}
for (const wave of [10, 20, 22, 24, 26, 30, 31, 51])
  for (const variant of ["base", "tap0", "tap5", "courage", "hp10", "attack10"])
    encounter(wave, "mix", 7, 0, variant);

const save = table(
  "save.csv",
  "allies,bytes,medianEncodeMs,medianDecodeMs,roundTrip",
);
for (const size of [0, 50, 300, 1200, 5000]) {
  const s = initial();
  units(s, size, mix);
  const text = encode(s, 0);
  function measure(fn) {
    fn();
    const times = [];
    for (let i = 0; i < 9; i++) {
      const start = performance.now();
      fn();
      times.push(performance.now() - start);
    }
    return times.sort((a, b) => a - b)[4].toFixed(3);
  }
  save(
    size,
    Buffer.byteLength(text),
    measure(() => encode(s, 0)),
    measure(() => decode(text)),
    decode(text).state.units.length === size,
  );
}
const cap = table(
  "bounds.csv",
  "level,slimeHP,turtleHP,wave,baseEnemyHP,damage,enemyCount,baseBountyG",
);
for (const level of [
  0, 20, 40, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 60, 65, 70, 100,
]) {
  const s = initial();
  s.frontierLevel = level;
  const wave = 21 + level * 10,
    def = waveDefinition(wave);
  cap(
    level,
    maxAllyHP(s, "slime"),
    maxAllyHP(s, "turtle"),
    wave,
    def.hp,
    def.damage,
    def.count,
    def.bounty,
  );
}

function staffed() {
  const s = initial();
  Object.assign(s, { money: "100000", best: 3, advanced: true });
  Object.assign(s.lab, { scientist: true, era: 3 });
  must(s, { type: "build", kind: "house", tile: 33 });
  return s;
}
const labor = table(
  "labor.csv",
  "job,workers,seed,movePct,workPct,freePct,slime,mash,boar,turtle,fin,koi,fairy,forge,mist,queen,seedG,stockUsedNet,feedUsedNet,gearUsedNet,slimeSoulsUsedNet,partsUsedNet,fluidUsedNet",
);
for (const job of [
  "farmer",
  "pier",
  "ranch",
  "pond",
  "fairy",
  "forge",
  "mist",
  "queen",
]) {
  for (const seed of job === "pier" ? [71321, 1, 42, 12345, 22222] : [71321]) {
    for (const count of job === "farmer" ? [1, 2, 3] : [1]) {
      const s = staffed();
      s.seed = seed;
      s.studies.push("pond", "pier", "ranch");
      s.unlocked.push("mash");
      const kind =
        { fairy: "altar", queen: "altar", mist: "culture", forge: "workshop" }[
          job
        ] ?? job;
      if (job !== "farmer") must(s, { type: "build", kind, tile: 18 });
      if (kind !== job)
        must(s, { type: "factoryRecipe", tile: 18, recipe: job });
      for (let i = 0; i < count; i++) must(s, { type: "hire", job: kind });
      let move = 0,
        work = 0;
      const used = [0, 0, 0, 0, 0, 0];
      for (let i = 0; i < 6000; i++) {
        Object.assign(s, { stock: 30, gear: 30, feed: 30 });
        s.souls.slime = 30;
        s.lab.parts = 30;
        s.lab.fluid = 30;
        tick(s, true);
        for (const w of s.workers) {
          if (w.progress || w.route.length) move++;
          else if (w.target !== null) work++;
        }
        [
          s.stock,
          s.feed,
          s.gear,
          s.souls.slime,
          s.lab.parts,
          s.lab.fluid,
        ].forEach((n, k) => (used[k] += 30 - n));
      }
      const pct = (n) => (n / (60 * count)).toFixed(2);
      labor(
        job,
        count,
        seed,
        pct(move),
        pct(work),
        pct(6000 * count - move - work),
        ...[
          "slime",
          "mash",
          "boar",
          "turtle",
          "fin",
          "koi",
          "fairy",
          "forge",
          "mist",
          "queen",
        ].map((k) => s.stats.produced[k] ?? 0),
        s.stats.expense.seed,
        ...used,
      );
    }
  }
}
const carts = table(
  "carts.csv",
  "collectors,haul,hireG,upgradeG,kills,stock,transit,ground,discarded,seconds",
);
for (const count of [0, 1, 2, 3])
  for (const haul of count ? [0, 1, 3] : [0]) {
    const s = staffed();
    must(s, { type: "level", tile: 33 });
    must(s, { type: "hire", job: "farmer" });
    for (let i = 0; i < count; i++) must(s, { type: "hireCollector" });
    for (let i = 0; i < haul; i++) must(s, { type: "upgrade", key: "haul" });
    units(s, 8, ["slime"]);
    must(s, { type: "sortieMode", mode: "repeat" });
    must(s, { type: "wave", wave: 3 });
    for (let i = 0; i < 18000; i++) tick(s);
    carts(
      count,
      haul,
      Number(s.stats.expense.hire) - 40,
      s.stats.expense.research,
      s.stats.kills.slime,
      s.stock,
      transitMaterials(s),
      s.drops.length,
      s.discardedMaterials,
      s.clock / 10,
    );
  }
const restart = table(
  "recovery.csv",
  "minimum,mode,best,wave,status,wins,peakArmy,stable,money,seconds",
);
for (const minimum of [1, 4, 25, 100]) {
  const s = staffed();
  must(s, { type: "hire", job: "farmer" });
  must(s, { type: "recovery", mode: "fallback", minimum });
  must(s, { type: "wave", wave: 4 });
  s.gateHP = 1;
  s.enemies[0].x = gate.x;
  tick(s);
  if (s.result !== "lost") throw Error(s.result);
  const saved = encode(s, 0);
  let peak = 0,
    wins = 0;
  for (let i = 0; i < 36000; i++) {
    const fighting = s.result === "fight";
    tick(s);
    if (fighting && s.result === "won") wins++;
    peak = Math.max(s.units.length, peak);
  }
  restart(
    minimum,
    "live",
    s.best,
    s.wave,
    s.result,
    wins,
    peak,
    stableWave(s),
    s.money,
    3600,
  );
  const result = resume(decode(saved), 3600000);
  const after = result.save.state;
  restart(
    minimum,
    "away",
    after.best,
    after.wave,
    after.result,
    result.wins,
    "",
    stableWave(after),
    after.money,
    3600,
  );
}
