const { chromium } = require("playwright");
const fs = require("node:fs");
async function trial(browser, width, height, touch) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:5195/");
  const canvas = page.locator("#world canvas");
  await canvas.waitFor();
  const interact = async (name) =>
    page
      .getByRole("button", { name, exact: true })
      .first()
      [touch ? "tap" : "click"]();
  const measure = async (stage) => {
    const info = await page.evaluate(() => {
      const sizes = [...document.querySelectorAll("button")]
        .map((b) => {
          const r = b.getBoundingClientRect();
          return [
            b.ariaLabel || b.innerText,
            Math.round(r.width),
            Math.round(r.height),
          ];
        })
        .filter(([, w, h]) => w && h);
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        small: sizes.filter(([, w, h]) => Math.min(w, h) < 32).slice(0, 8),
        buttons: sizes.length,
        panelHeight: document.querySelector(".side-panel")?.clientHeight,
        status: document.querySelector('[role="status"]')?.innerText,
        footer: document.querySelector("footer")?.innerText,
      };
    });
    fs.appendFileSync(
      "ui.jsonl",
      JSON.stringify({ width, height, stage, ...info, errors }) + "\n",
    );
    const keep = ["1280-start", "390-battle", "390-hire"].includes(
      width + "-" + stage,
    );
    await page.screenshot(
      keep ? { path: "g1-" + width + "-" + stage + ".png" } : {},
    );
  };
  await measure("start");
  const target = async () => {
    const box = await canvas.boundingBox(),
      scale = box.height / 256;
    const x = box.x + (touch ? box.width / 2 - 16 * scale : 112 * scale);
    const y = box.y + 112 * scale;
    if (touch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  };
  await interact("マップ");
  await interact("農場");
  await page.waitForTimeout(300);
  await interact("作業");
  await measure("focus");
  const started = Date.now();
  await target();
  await page.waitForTimeout(600);
  await measure("seed");
  await page.getByRole("status").filter({ hasText: "水やり" }).waitFor();
  await target();
  await page.locator('[role="status"]', { hasText: "「回収」" }).waitFor();
  await interact("回収");
  await target();
  await page.locator("footer", { hasText: "戦闘中" }).waitFor();
  await page.waitForTimeout(2000);
  await measure("battle");
  await page.locator("footer", { hasText: "勝利" }).waitFor({ timeout: 20000 });
  console.log(width, "first win ms", Date.now() - started);
  await interact("経営");
  await measure("manage");
  await interact("NPC雇用");
  await measure("hire");
  await page.close();
}
(async () => {
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
  });
  try {
    fs.writeFileSync("ui.jsonl", "");
    await trial(browser, 1280, 820, false);
    await trial(browser, 390, 844, true);
  } finally {
    await browser.close();
  }
})();
