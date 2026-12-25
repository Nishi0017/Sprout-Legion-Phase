import { expect, it } from "vitest";
import Decimal from "break_eternity.js";
import { maxWaveEnemies, waveDefinition } from "../src/content/rules";
import { newAlly } from "../src/core/allies";
import { initial, command, tick } from "../src/core/game";
import { encode, decode, type Save } from "../src/persistence/save";
import { resume } from "../src/persistence/away";

function measure(work: () => void) {
  const start = performance.now();
  work();
  return Math.round((performance.now() - start) * 10) / 10;
}

it("大きな整数の収支と大軍の戦闘・離席負荷を測定", () => {
  const amounts = [16, 100, 1000].map((digits) => {
    const start = "1" + "0".repeat(digits - 1);
    const rounds = 10000;
    let exact = start;
    let decimal = start;
    const exactMs = measure(() => {
      for (let i = 0; i < rounds; i++) exact = (BigInt(exact) + 5n).toString();
    });
    const decimalMs = measure(() => {
      for (let i = 0; i < rounds; i++)
        decimal = new Decimal(decimal).add(5).toString();
    });
    expect(BigInt(exact) - BigInt(start)).toBe(5n * BigInt(rounds));
    return {
      digits,
      rounds,
      exactMs,
      decimalMs,
      decimalPreservesDelta: decimal === exact,
    };
  });
  const battles = [13, 151].map((wave) => {
    const s = initial();
    s.best = wave;
    s.power = 3;
    s.sortieMode = "repeat";
    s.awayWave = wave;
    if (wave > 13) {
      s.advanced = true;
      Object.assign(s.lab, { scientist: true, era: 3 });
      s.frontierLevel = 9;
      s.skills.push("frontier");
    }
    const initialUnits = 1200;
    for (let i = 0; i < initialUnits; i++)
      s.units.push(newAlly(s, i % 3 === 0 ? "turtle" : "thorn", 8, 4));
    expect(command(s, { type: "wave", wave })).toBe("");
    const enemies = s.enemies.length;
    expect(enemies).toBe(
      wave === 151 ? maxWaveEnemies : waveDefinition(wave).count,
    );
    const saved = encode(s, 0);
    const probe = decode(saved).state;
    const ticks = 900;
    const liveMs = measure(() => {
      for (let i = 0; i < ticks; i++) tick(probe);
    });
    const restored: Save = decode(saved);
    const awayMs = measure(() => resume(restored, ticks * 200));
    expect(probe.clock).toBe(ticks);
    expect(restored.state.clock).toBe(ticks);
    expect(restored.state.best).toBe(wave);
    expect(decode(encode(restored.state, ticks * 200)).state).toEqual(
      restored.state,
    );
    return {
      wave,
      initialUnits,
      enemies,
      ticks,
      liveMs,
      awayMs,
      kills: probe.stats.kills,
    };
  });
  console.log(JSON.stringify({ amounts, battles }, null, 2));
}, 120000);
