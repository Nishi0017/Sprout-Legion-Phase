import { expect, it } from "vitest";
import { command, initial, tick, type State } from "../src/core/game";
import { beds } from "../src/core/estate";
import { farm, farmJobs, stepMs } from "../src/content/rules";
import { labRules, research } from "../src/content/life";
import { encode, decode } from "../src/persistence/save";
import { resume } from "../src/persistence/away";

const seconds = (ticks: number) => (ticks * stepMs) / 1000;
type Action = Parameters<typeof command>[1];
function doAction(s: State, action: Action) {
  expect(command(s, action)).toBe("");
}

function metrics(s: State) {
  return {
    gold: Number(s.money),
    income: s.stats.income,
    expense: s.stats.expense,
    produced: s.stats.produced,
    losses: s.fallen,
    stock: s.stock,
    active: s.units.length,
  };
}

function campaign(push = false) {
  const s = initial();
  const milestones: Record<string, number> = {};
  const mark = (name: string) => {
    milestones[name] ??= seconds(s.clock);
  };
  let peakArmy = 0;
  let nextChallenge = 3000;
  for (let i = 0; i < 18000; i++) {
    if (i % 20 === 0) {
      if (s.best) {
        if (!beds(s)) command(s, { type: "build", kind: "house", tile: 33 });
        if (
          !s.workers.some((w) => w.job === "farmer") &&
          !command(s, { type: "hire", job: "farmer" })
        ) {
          mark("firstHire");
          mark("automation");
        }
      }
      if (i % 150 === 0 || i % 150 === 10) {
        if (s.stock >= 22 && !s.lab.auto) doAction(s, { type: "sell" });
        for (const drop of [...s.drops])
          command(s, { type: "collectDrop", id: drop.id });
      }
      const recoveryWave = s.best >= 3 ? 3 : s.wave;
      if (s.result === "lost" && s.units.length >= 4)
        doAction(s, { type: "wave", wave: recoveryWave });
      if (
        push &&
        s.best >= 3 &&
        s.clock >= nextChallenge &&
        s.result === "won" &&
        s.best < 40
      ) {
        if (s.power < 3) command(s, { type: "upgrade", key: "power" });
        if (!s.longevity) command(s, { type: "upgrade", key: "longevity" });
        if (
          s.units.length >= 8 &&
          !command(s, { type: "wave", wave: s.best + 1 })
        )
          nextChallenge += 1200;
      }
      if (s.result === "won" && !s.restart && s.best < 3 && s.units.length) {
        s.sortieMode = "advance";
        doAction(s, { type: "wave", wave: s.best + 1 });
      }
      if (s.best >= 3) s.sortieMode = "repeat";
      if (
        s.best >= 3 &&
        s.wave !== 3 &&
        s.result !== "fight" &&
        s.units.length >= 4
      )
        doAction(s, { type: "wave", wave: 3 });
      if (!s.advanced && s.workers.some((w) => w.job === "farmer")) {
        if (!s.unlocked.includes("mash"))
          command(s, { type: "research", crop: "mash" });
        if (!command(s, { type: "advance" })) mark("village");
      }
      if (
        s.advanced &&
        !s.lab.scientist &&
        !command(s, { type: "lab", task: "hire" })
      )
        mark("scientist");
      if (
        s.lab.scientist &&
        s.lab.era < 3 &&
        !command(s, { type: "lab", task: "study" })
      ) {
        mark("era" + s.lab.era);
        if (s.lab.era === 2) doAction(s, { type: "lab", task: "auto" });
      }
      if (s.lab.era === 3 && !s.collector) {
        const house = s.sites.find((site) => site.kind === "house")!;
        if (house.level === 1) command(s, { type: "level", tile: house.tile });
        command(s, { type: "hireCollector" });
      }
      if (s.collector && !s.studies.includes("pier"))
        command(s, { type: "study", method: "pier" });
      if (s.studies.includes("pier")) {
        const b = s.sites.find((site) => site.kind === "pier");
        if (!b) command(s, { type: "build", kind: "pier", tile: 18 });
        else {
          if (!s.workers.some((w) => w.job === "pier"))
            command(s, { type: "hire", job: "pier" });
          if (
            !s.sites.some((site) => site.kind === "processor") &&
            !command(s, { type: "build", kind: "processor", tile: 19 })
          )
            command(s, { type: "factoryRecipe", tile: 19, recipe: "gear" });
        }
      }
      if (
        s.collector &&
        s.unlocked.includes("mash") &&
        s.plots[0].plan !== "mash"
      )
        doAction(s, { type: "planBeds", crop: "mash", indices: [0] });
      if (s.collector && !s.unlocked.includes("thorn"))
        command(s, { type: "research", crop: "thorn" });
      if (s.unlocked.includes("thorn") && s.plots[1].plan !== "thorn")
        doAction(s, { type: "planBeds", crop: "thorn", indices: [1] });
      for (const job of farmJobs)
        if (!s.workers.some((w) => w.job === "farmer"))
          for (const [index, p] of s.plots.entries()) {
            const stage = { plant: "empty", water: "seed", harvest: "ready" }[
              job
            ];
            if (p.stage === stage) command(s, { type: job, index });
          }
    }
    tick(s);
    if (s.best) mark("firstWin");
    peakArmy = Math.max(peakArmy, s.units.length);
    if (
      Number(s.money) < 0 ||
      s.units.some((unit) => unit.expires! <= s.clock) ||
      s.stock < 0
    )
      throw Error("経済・収容上限違反");
  }
  return {
    s,
    milestones,
    peakArmy,
  };
}

function productionWindow(simultaneous: boolean, souls = 6) {
  const s = initial();
  Object.assign(s, { best: 3, advanced: true, stock: 30, money: "500" });
  s.unlocked.push("mash");
  Object.assign(s.lab, { scientist: true, era: 3, parts: 6 });
  const products = simultaneous
    ? (["forge", "mist"] as const)
    : (["forge"] as const);
  doAction(s, { type: "build", kind: "workshop", tile: 18 });
  if (simultaneous) doAction(s, { type: "build", kind: "culture", tile: 19 });
  // Fixed inputs isolate the independent facilities from combat and drops.
  s.souls.slime = souls;
  doAction(s, { type: "reserve", index: 0, crop: "slime", count: 4 });
  for (let i = 0; i < 4; i++) {
    s.plots[0].stage = "ready";
    expect(command(s, { type: "harvest", index: 0 }, true)).toBe("");
  }
  s.lab.fluid = 3;
  const completions: Record<string, number> = {};
  let attemptsBlocked = 0;
  let occupied = 0;
  for (let i = 0; i < 600; i++) {
    if (i % 10 === 0) {
      for (const task of products) {
        const tile = task === "forge" ? 18 : 19;
        if ((s.stats.produced[task] ?? 0) >= 3) continue;
        const error = command(s, { type: "produceFactory", tile }, true);
        if (error === "生産中") attemptsBlocked++;
      }
    }
    if (s.sites.some((b) => b.factory?.cycle)) occupied++;
    tick(s, true);
    for (const kind of products)
      if (s.stats.produced[kind]) completions[kind] ??= seconds(s.clock);
  }
  return {
    firstCompleted: completions,
    blockedAttempts: attemptsBlocked,
    occupiedSeconds: seconds(occupied),
    forge: s.stats.produced.forge ?? 0,
    mist: s.stats.produced.mist ?? 0,
  };
}

it("6.5-F 新規開始から30分・独立生産枠・24時間離席を計測", () => {
  const { s, ...summary } = campaign();
  expect(summary.milestones.automation).toBeGreaterThan(0);
  expect(s.lab.era).toBe(3);
  expect(s.collector).toBe(true);
  const lab = {
    solo: productionWindow(false),
    parallel: productionWindow(true),
    scarceSouls: productionWindow(true, 3),
  };
  const { s: advancing, ...advanceSummary } = campaign(true);
  expect(advancing.best).toBeGreaterThan(s.best);
  expect(lab.parallel.firstCompleted.mist).toBeLessThan(
    lab.parallel.firstCompleted.forge,
  );
  const away: Record<string, unknown> = {};
  for (const auto of [false, true]) {
    const snapshot = decode(encode(s, 0));
    if (snapshot.state.lab.auto !== auto)
      doAction(snapshot.state, { type: "lab", task: "auto" });
    doAction(snapshot.state, { type: "away", wave: 3 });
    const result = resume(snapshot, 86400000);
    const restored = decode(encode(result.save.state, 86400000));
    expect(result.steps * stepMs).toBe(43_200_000);
    expect(restored.state.best).toBe(s.best);
    expect(resume(restored, 86400000).gold).toBe(0);
    const after = restored.state;
    const produced = Object.fromEntries(
      Object.entries(after.stats.produced).map(([kind, n]) => [
        kind,
        n - (s.stats.produced[kind as keyof State["stats"]["produced"]] ?? 0),
      ]),
    );
    away[auto ? "autoSell" : "noAutoSell"] = {
      seconds: seconds(result.steps),
      gold: result.gold,
      sale: Number(after.stats.income.sale) - Number(s.stats.income.sale),
      seed: Number(after.stats.expense.seed) - Number(s.stats.expense.seed),
      losses: result.losses,
      stock: after.stock,
      produced,
    };
  }
  for (const state of [s, advancing]) {
    const add = (items: string[]) =>
      items.reduce((sum, value) => sum + Number(value), 0);
    expect(Number(state.money)).toBe(
      farm.gold +
        add(Object.values(state.stats.income)) -
        add(Object.values(state.stats.expense)),
    );
  }
  console.log(
    JSON.stringify(
      {
        research: {
          secondsPerPoint: seconds(labRules.period),
          costs: research,
        },
        campaign: { ...summary, ...metrics(s), best: s.best },
        advancing: {
          ...advanceSummary,
          ...metrics(advancing),
          best: advancing.best,
        },
        lab,
        away,
      },
      null,
      2,
    ),
  );
}, 180000);
