import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
import { initial, command } from "../../src/core/game";
import { newAlly } from "../../src/core/allies";
import { encode, decode } from "../../src/persistence/save";

async function run() {
  const s = initial();
  Object.assign(s, {
    lots: 3,
    best: 151,
    advanced: true,
    money: String(10n ** 39n),
    stock: 30,
    frontierLevel: 9,
  });
  Object.assign(s.lab, { scientist: true, era: 3 });
  s.skills.push("frontier");
  const must = (a) => {
    const err = command(s, a);
    if (err) throw Error(err);
  };
  for (let i = 0; i < 6; i++)
    must({ type: "build", kind: "house", tile: 64 + i });
  let placed = 0;
  for (let tile = 80; tile < 192 && placed < 30; tile++) {
    if (tile % 8 < 4 && !command(s, { type: "build", kind: "processor", tile }))
      placed++;
  }
  if (placed !== 30) throw Error("build");
  for (let i = 0; i < 18; i++) must({ type: "hire", job: "farmer" });
  for (let i = 0; i < 1200; i++)
    s.units.push(newAlly(s, i % 3 === 0 ? "turtle" : "thorn", 8, 4));
  must({ type: "wave", wave: 151 });
  must({ type: "away", wave: 151 });
  const raw = encode(s, 0);
  decode(raw);
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    await page.addInitScript((raw) => {
      const saved = JSON.parse(raw);
      saved.savedAt = Date.now() - 86400000;
      localStorage.setItem("sprout-legion.save", JSON.stringify(saved));
    }, raw);
    const start = performance.now();
    await page.goto("http://127.0.0.1:5195/", { waitUntil: "commit" });
    await page.getByText("離席中の結果を計算中…").waitFor({ timeout: 15000 });
    const loadingMs = Math.round(performance.now() - start);
    const result = page.getByRole("dialog", { name: "おかえりなさい！" });
    await result.waitFor({ timeout: 420000 });
    const totalMs = Math.round(performance.now() - start);
    const after = await page.evaluate(() =>
      localStorage.getItem("sprout-legion.save"),
    );
    const state = decode(after).state;
    const summary = {
      loadingMs,
      totalMs,
      sites: s.sites.length,
      workers: s.workers.length,
      beforeBytes: Buffer.byteLength(raw),
      afterBytes: Buffer.byteLength(after),
      allies: state.units.length,
      feed: state.feed,
      stock: state.stock,
      netG: String(BigInt(state.money) - BigInt(s.money)),
      text: await result.innerText(),
    };
    writeFileSync("return.json", JSON.stringify(summary, null, 2) + "\n");
    await result.getByRole("button", { name: "離席リザルトを閉じる" }).tap();
    await result.waitFor({ state: "hidden" });
  } finally {
    await browser.close();
  }
}
run();
