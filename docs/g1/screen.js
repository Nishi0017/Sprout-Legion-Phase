import { chromium } from "playwright";
import { writeFileSync, appendFileSync } from "node:fs";
import { initial, tick, command } from "../../src/core/game";
import { newAlly } from "../../src/core/allies";
import { gate } from "../../src/content/rules";
import { encode, decode } from "../../src/persistence/save";

async function load(browser, width, height, s) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: width === 390,
  });
  page.setDefaultTimeout(10000);
  const raw = encode(s, 0);
  if (decode(raw).state.units.length !== s.units.length) throw Error("save");
  await page.addInitScript((data) => {
    const save = JSON.parse(data);
    save.savedAt = Date.now();
    localStorage.setItem("sprout-legion.save", JSON.stringify(save));
  }, raw);
  await page.goto("http://127.0.0.1:5195/");
  await page.locator("#world canvas").waitFor();
  return page;
}
async function run() {
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
  });
  try {
    const s = initial();
    Object.assign(s, {
      advanced: true,
      best: 30,
      frontierLevel: 2,
      sortieStopped: true,
    });
    Object.assign(s.lab, { era: 3, scientist: true });
    const page = await load(browser, 390, 844, s);
    for (const name of ["経営", "生き物の里"])
      await page.getByRole("button", { name, exact: true }).first().tap();
    const entry = page
      .locator("p", { hasText: "岩イノシシ" })
      .filter({ hasText: "HP" })
      .last();
    await entry.scrollIntoViewIfNeeded();
    const ui = await entry.innerText();
    await page.close();
    s.sortieStopped = false;
    s.units.push(newAlly(s, "boar", gate.x, gate.y));
    const err = command(s, { type: "wave", wave: 31 });
    if (err) throw Error(err);
    const e = s.enemies[0];
    e.x = gate.x;
    const hp = e.hp;
    tick(s);
    writeFileSync(
      "screen.jsonl",
      JSON.stringify({ ui, level: 2, wave: 31, damage: hp - e.hp }) + "\n",
    );
    for (const [width, height] of [
      [1280, 820],
      [390, 844],
    ])
      for (const size of [50, 1200]) {
        const f = initial();
        Object.assign(f, { advanced: true, best: 150 });
        for (let i = 0; i < size; i++)
          f.units.push(newAlly(f, "slime", gate.x, gate.y));
        const err = command(f, { type: "wave", wave: 151 });
        if (err) throw Error(err);
        const view = await load(browser, width, height, f);
        const metrics = await view.evaluate(async () => {
          const raf = () => new Promise((r) => requestAnimationFrame(r));
          let prev = await raf();
          const start = prev;
          const delta = [];
          const status = () => document.querySelector("footer")?.innerText;
          const before = status();
          while (prev - start < 4000) {
            const t = await raf();
            delta.push(t - prev);
            prev = t;
          }
          delta.sort((a, b) => a - b);
          return {
            before,
            after: status(),
            frames: delta.length,
            ms: Math.round(prev - start),
            p95: Math.round(delta[Math.ceil(delta.length * 0.95) - 1]),
            max: Math.round(delta.at(-1)),
          };
        });
        appendFileSync(
          "screen.jsonl",
          JSON.stringify({ width, height, size, ...metrics }) + "\n",
        );
        await view.close();
      }
  } finally {
    await browser.close();
  }
}
run();
