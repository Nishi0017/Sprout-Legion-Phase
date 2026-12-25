import { eras, labRules, research as eraResearch } from "../src/content/life";
import { stepMs } from "../src/content/rules";
import { test, expect, type Page } from "@playwright/test";
import { newAlly } from "../src/core/allies";
import { command, initial } from "../src/core/game";
import { encode } from "../src/persistence/save";
const eraButton = (index: number) =>
  `${eras[index + 1]}へ進む ${eraResearch[index]} pt`;

function housedGame() {
  const game = initial();
  game.sites.unshift({ tile: 33, kind: "house", level: 1 });
  game.blocked.unshift(33);
  return game;
}

async function startWithHouse(page: Page, pausePurchases = false) {
  const game = housedGame();
  if (pausePurchases) {
    game.recovery.mode = "pause";
    game.preparing = true;
  }
  await page.addInitScript(
    (raw) => {
      if (!localStorage.getItem("sprout-legion.save")) {
        const save = JSON.parse(raw);
        save.savedAt = Date.now();
        localStorage.setItem("sprout-legion.save", JSON.stringify(save));
      }
    },
    encode(game, 0),
  );
}

for (const mobile of [false, true]) {
  test.describe(mobile ? "スマホ" : "PC", () => {
    test.use({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1280, height: 820 },
      hasTouch: mobile,
    });
    test("農作業、カメラ、自動出撃、勝利、再購入", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto("/");
      const canvas = page.locator("#world canvas");
      await expect(canvas).toBeVisible();
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      const gold = page.locator("strong");
      await button("農場").click();
      const box = (await canvas.boundingBox())!;
      const zoom = box.height / 256;
      const x = box.x + (mobile ? box.width / 2 - 16 * zoom : 112 * zoom);
      const y = box.y + 80 * zoom;
      const tap = async () => {
        const current = (await canvas.boundingBox())!;
        const scale = current.height / 256;
        const targetX =
          current.x + (mobile ? current.width / 2 - 16 * scale : 112 * scale);
        const targetY = current.y + 112 * scale;
        return mobile
          ? page.touchscreen.tap(targetX, targetY)
          : page.mouse.click(targetX, targetY);
      };
      const view = () =>
        canvas.evaluate((el) => (el as HTMLCanvasElement).toDataURL());
      const before = await view();
      if (mobile) {
        const cdp = await page.context().newCDPSession(page);
        const touch = (
          type: "touchStart" | "touchMove" | "touchEnd",
          touchPoints: { x: number; y: number }[],
        ) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
        await touch("touchStart", [{ x, y }]);
        await touch("touchMove", [{ x: x - 100, y }]);
        await touch("touchEnd", []);
        await expect.poll(async () => (await view()) !== before).toBe(true);
        const dragged = await view();
        await touch("touchStart", [
          { x, y },
          { x: x + 40, y },
        ]);
        await touch("touchMove", [
          { x: x - 20, y },
          { x: x + 80, y },
        ]);
        await touch("touchEnd", []);
        await expect.poll(async () => (await view()) !== dragged).toBe(true);
      } else {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x - 120, y, { steps: 6 });
        await page.mouse.up();
      }
      await expect.poll(async () => (await view()) !== before).toBe(true);
      await expect(gold).toHaveText("50 G");
      await button("農場").click();
      await page.waitForTimeout(150);
      await tap();
      await expect(gold).toHaveText("49 G");
      await button("水やり").click();
      await tap();
      await expect(page.getByRole("status")).toContainText("成長中");
      await expect(page.getByRole("status")).toContainText("「収穫」", {
        timeout: 10000,
      });
      await button("収穫").click();
      await tap();
      await expect(page.locator("footer")).toContainText("移動 1");
      await button("戦場").click();
      await expect(page.locator("footer")).toContainText("移動 0");
      await page.screenshot({ path: test.info().outputPath("battle.png") });
      const harvestTop = () =>
        button("収穫").evaluate(
          (el) => el.getBoundingClientRect().top + window.scrollY,
        );
      const beforeReward = await harvestTop();
      await expect(gold).toHaveText("74 G", { timeout: 22000 });
      const reward = page.getByRole("region", { name: "初攻略の報酬" });
      await expect(reward).toContainText("＋25 G");
      await expect(reward).toContainText("討伐 3体＋15 G");
      await expect(reward).toContainText("初攻略ボーナス＋10 G");
      expect(await harvestTop()).toBeCloseTo(beforeReward, 0);
      await page.screenshot({
        path: test.info().outputPath("first-clear.png"),
      });
      await expect(page.locator(".waveLabel")).toHaveText("Wave 1-1");
      await button("農場").click();
      await button("種まき").click();
      await tap();
      await expect(gold).toHaveText("73 G");
      await expect(page.locator("footer")).toContainText("勝利");

      const press = async (name: string) =>
        mobile ? button(name).tap() : button(name).click();
      await press("経営");
      await press("統計");
      const totals = page.getByRole("region", { name: "累計の統計" });
      await expect(totals).toContainText("生産1 体");
      const fillsPanel = async (card: typeof totals) =>
        card.evaluate(
          (el) => el.clientWidth >= el.parentElement!.clientWidth - 4,
        );
      expect(await fillsPanel(totals)).toBe(true);
      const breakdown = totals.getByText("収支の内訳");
      if (mobile) await breakdown.tap();
      else await breakdown.click();
      await expect(totals.getByText("初攻略報酬").locator("..")).toContainText(
        "10 G",
      );
      await expect(totals.getByText("種・稚体").locator("..")).toContainText(
        "2 G",
      );
      await page.screenshot({
        path: test.info().outputPath("economy-stats.png"),
      });
      await press("図鑑");
      const slimeEntry = page.getByRole("article", {
        name: "スライム",
        exact: true,
      });
      await expect(slimeEntry).toContainText("発見済み");
      expect(await fillsPanel(slimeEntry)).toBe(true);
      await expect(slimeEntry.locator("img")).toHaveAttribute(
        "src",
        /^data:image\/png/,
      );
      if (mobile) await slimeEntry.locator("summary").tap();
      else await slimeEntry.locator("summary").click();
      await expect(slimeEntry.getByText(/寿命 75 秒/)).toBeVisible();
      const unknown = page.getByRole("article", {
        name: "未発見",
        exact: true,
      });
      await expect(unknown).toHaveCount(10);
      await expect(unknown.first().locator("img")).toHaveCSS(
        "filter",
        "brightness(0)",
      );
      await expect(unknown.first().locator("details, dl")).toHaveCount(0);
      await expect(page.getByText("紅蓮鯉")).toHaveCount(0);
      await page.screenshot({ path: test.info().outputPath("bestiary.png") });
      await press("閉じる");
      if (mobile) {
        await page.setViewportSize({ width: 844, height: 390 });
        await expect
          .poll(async () => (await canvas.boundingBox())!.width)
          .toBeLessThan(580);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(844);
      }
      expect(errors).toEqual([]);
    });
  });
}
test("初勝利後の敗北から攻略済みWaveを選び、仲間を育てて再出撃", async ({
  page,
}) => {
  const game = initial();
  Object.assign(game, { best: 1, wave: 2, money: "74", tutorial: "manual" });
  command(game, { type: "wave", wave: 2 });
  await page.addInitScript(
    (raw) => {
      if (!localStorage.getItem("sprout-legion.save"))
        localStorage.setItem("sprout-legion.save", raw);
    },
    encode(game, Date.now()),
  );
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(page.locator("footer")).toContainText("敗北", {
    timeout: 35000,
  });
  const status = page.getByRole("status");
  await expect(status).toContainText("敗北");
  await expect(status).toContainText("種まき");
  await expect(status).not.toContainText("初勝利");
  await expect(page.locator("strong")).toHaveText("74 G");
  await expect(button("出撃開始")).toBeDisabled();
  await button("前のWave").click();
  await expect(page.locator(".waveLabel")).toHaveText("Wave 1-1");
  await expect(button("出撃開始")).toBeDisabled();

  await button("農場").click();
  const box = (await page.locator("canvas").boundingBox())!;
  const zoom = box.height / 256;
  const plot = () => page.mouse.click(box.x + 112 * zoom, box.y + 112 * zoom);
  await button("種まき").click();
  await plot();
  await button("水やり").click();
  await plot();
  await expect(status).toContainText("収穫", { timeout: 10000 });
  await button("収穫").click();
  await plot();
  await expect(button("出撃開始")).toBeEnabled();
  await button("出撃開始").click();
  await expect(page.locator("footer")).toContainText("門 12/12");
});

test("スマホの連続収穫中はカメラが移動せず4体を収穫できる", async ({
  browser,
}) => {
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 360, height: 740 },
  });
  const game = initial();
  for (const plot of game.plots) plot.stage = "ready";
  await page.addInitScript(
    (raw) => {
      if (!localStorage.getItem("sprout-legion.save"))
        localStorage.setItem("sprout-legion.save", raw);
    },
    encode(game, Date.now()),
  );
  await page.goto("/");
  const canvas = page.locator("canvas");
  await expect(canvas).toBeVisible();
  await page.getByRole("button", { name: "収穫", exact: true }).tap();
  const box = (await canvas.boundingBox())!;
  const zoom = box.height / 256;
  for (let i = 0; i < 4; i++) {
    if (i) await page.waitForTimeout(400);
    await page.touchscreen.tap(
      box.x + box.width / 2 + (i % 2 ? 16 : -16) * zoom,
      box.y + (112 + 32 * Math.floor(i / 2)) * zoom,
    );
    await expect(page.locator("header")).toContainText(`軍団 ${i + 1} 体`);
  }
  await page.close();
});

test("手動で雇用費を稼ぎ、畑の管理人による栽培・出撃と研究を確認", async ({
  page,
}) => {
  test.setTimeout(200000);
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const canvas = page.locator("#world canvas");
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  const tend = async (name: string) => {
    await button(name).click();
    for (const x of [112, 144])
      for (const y of [112, 144])
        await page.mouse.click(
          box.x + (x * box.height) / 256,
          box.y + (y * box.height) / 256,
        );
  };
  await tend("種まき");
  await expect(page.locator("strong")).toHaveText("46 G");
  await tend("水やり");
  await expect(page.getByRole("status")).toContainText("「収穫」", {
    timeout: 10000,
  });
  // All four beds must have finished growing before the first harvest.
  await page.waitForTimeout(500);
  await tend("収穫");
  await expect(page.locator("footer")).toContainText("勝利");
  await page.getByLabel("出撃モード").selectOption("repeat");
  await button("出撃開始").click();
  await expect(page.locator("header")).toContainText("軍団 4 体");
  const funds = async () =>
    Number((await page.locator("strong").innerText()).split(" ")[0]);
  await expect.poll(funds, { timeout: 100000 }).toBeGreaterThanOrEqual(165);
  await button("建設").click();
  await button("住宅 30 G").click();
  await tapFarmTile(page, 33, false);
  await tapFarmTile(page, 33, false);
  await button("建設を終了").click();
  await button("雇用 0/3").click();
  await button("畑の管理人を雇用").click();
  await expect(page.getByRole("dialog")).toContainText("種まき・水やり・収穫");
  await button("閉じる").click();
  await expect(page.locator("footer")).toContainText(/移動 [1-9]/, {
    timeout: 25000,
  });
  await page.screenshot({ path: test.info().outputPath("staff.png") });
  await expect.poll(funds, { timeout: 60000 }).toBeGreaterThanOrEqual(65);
  await button("栽培設定").click();
  await button("マッシュを研究").click();
  await button("マッシュの栽培を解放").click();
  await button("閉じる").click();
  await button("栽培設定").click();
  await button("マッシュを選択").click();
  await button("マップで栽培範囲を指定").click();
  const scale = box.height / 256;
  await page.mouse.move(box.x + 80 * scale, box.y + 90 * scale);
  await page.mouse.down();
  await page.mouse.move(box.x + 160 * scale, box.y + 118 * scale, { steps: 6 });
  await page.mouse.up();
  const plans = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("sprout-legion.save")!).state.plots.map(
      (p: { plan: string }) => p.plan,
    ),
  );
  expect(plans).toEqual(["mash", "mash", "slime", "slime"]);
  await button("範囲指定を終了").click();
  await button("雇用 1/3").click();
  await button("畑の管理人を解雇").click();
  await button("閉じる").click();
  await expect(button("雇用 0/3")).toBeVisible();
});
test("スマホで雇用・資金不足・解雇", async ({ browser }) => {
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  await startWithHouse(page, true);
  await page.goto("/");
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).tap();
  await tap("雇用 0/3");
  await tap("畑の管理人を雇用");
  await tap("畑の管理人を雇用");
  await expect(page.getByRole("alert")).toContainText("資金");
  await tap("畑の管理人を解雇");
  await tap("閉じる");
  await expect(page.locator("strong")).toHaveText("10 G");
  await tap("栽培設定");
  await tap("ソーンを研究");
  await expect(
    page.getByRole("button", { name: "ソーンの栽培を解放" }),
  ).toBeDisabled();
  await page.close();
});

async function tapFarmTile(page: Page, tile: number, mobile = true) {
  const canvas = page.locator("canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const zoom = box.height / 256;
  const col = tile % 8,
    row = Math.floor(tile / 8);
  const position = {
    x: (mobile ? box.width / 2 - 128 * zoom : 0) + (col + 0.5) * 32 * zoom,
    y: (row + 0.5) * 32 * zoom,
  };
  if (mobile) await canvas.tap({ position });
  else await canvas.click({ position });
}

test("スマホの農場で道路の建設・移動・強化・撤去、出撃と売却", async ({
  browser,
}) => {
  test.setTimeout(95000);
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  await startWithHouse(page);
  await page.goto("/");
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).tap();
  await tap("建設");
  const build = page.getByRole("group", { name: "マップ建設" });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await tap("道路 10 G");
  await tapFarmTile(page, 27);
  await expect(build).toContainText("ここには建設できません");
  await tapFarmTile(page, 27);
  await expect(page.locator("header strong")).toHaveText("50 G");
  await tapFarmTile(page, 18);
  await expect(build).toContainText("同じマスをもう一度押して建設");
  await expect(page.locator("header strong")).toHaveText("50 G");
  await page.screenshot({ path: test.info().outputPath("construction.png") });
  await tap("ここに建設");
  await tap("施設の管理");
  await tapFarmTile(page, 18);
  await tap("移動");
  await tapFarmTile(page, 19);
  await tap("ここに移動");
  await tap("強化 10 G");
  await expect(build).toContainText("道路 Lv.2");
  await tap("撤去");
  await tap("建設を終了");
  const plot = () => tapFarmTile(page, 27);
  await plot();
  await tap("水やり");
  await plot();
  await expect(page.getByRole("status")).toContainText("「収穫」", {
    timeout: 9000,
  });
  await tap("収穫");
  await plot();
  await expect(page.locator("header")).toContainText("軍団 1 体");
  await expect(page.locator("strong")).toHaveText("54 G", { timeout: 25000 });
  await tap("雇用 0/3");
  await tap("回収係を雇用 40 G");
  await expect(
    page.getByRole("button", { name: "回収係を解雇" }),
  ).toBeVisible();
  await tap("閉じる");
  await tap("経営");
  await tap("在庫");
  await expect(page.getByRole("dialog")).toContainText(/倉庫 [1-9]\d*\/30/, {
    timeout: 23000,
  });
  const sale = page.getByRole("button", {
    name: /倉庫素材を売却 ＋[1-9]\d* G/,
  });
  await sale.tap();
  await expect
    .poll(async () => Number((await savedState(page)).stats.income.sale))
    .toBeGreaterThan(0);
  await page.screenshot({ path: test.info().outputPath("inventory.png") });
  await page.close();
});

test("スマホで保存、再読込、書き出しと復元、破損復旧", async ({ browser }) => {
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  await startWithHouse(page, true);
  await page.goto("/");
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).tap();
  await tap("雇用 0/3");
  await tap("畑の管理人を雇用");
  await tap("閉じる");
  await page.reload();
  await expect(page.locator("strong")).toHaveText("10 G");
  await tap("保存・案内");
  await tap("今すぐ保存");
  const file = page.waitForEvent("download");
  await tap("JSONを書き出す");
  const path = await (await file).path();
  page.on("dialog", (d) => d.accept());
  await tap("データを初期化");
  await expect(page.locator("strong")).toHaveText("50 G");
  await tap("保存・案内");
  await page.locator("input[type=file]").setInputFiles(path!);
  await expect(page.locator("strong")).toHaveText("10 G");
  await tap("保存・案内");
  await tap("今すぐ保存");
  await page.evaluate(() =>
    localStorage.setItem("sprout-legion.save", "broken"),
  );
  await page.reload();
  await expect(page.getByText("保存データを読み込めません")).toBeVisible();
  await tap("前回の保存から復元");
  await expect(page.locator("strong")).toHaveText("10 G");
  await page.close();
});
test("背景化して復帰、長時間の離席計算を再読込で二重取得しない", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("canvas")).toBeVisible();
  await page.evaluate(() => {
    window.dispatchEvent(new Event("pagehide"));
    const key = "sprout-legion.save",
      data = JSON.parse(localStorage.getItem(key)!);
    data.savedAt -= 86400000;
    data.state.best = 1;
    data.state.units = [
      { id: 1, crop: "slime", x: 8, y: 4, hp: 12, cool: 0, hit: 0 },
    ];
    data.state.nextId = 2;
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  await expect(page.locator(".report")).toContainText("43200秒", {
    timeout: 20000,
  });
  const money = await page.locator("strong").innerText();
  expect(Number(money.split(" ")[0])).toBeGreaterThan(50);
  await page.reload();
  await expect(page.locator("strong")).toHaveText(money);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await page.waitForTimeout(1100);
  await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
  await expect(page.getByText("離席中の結果を計算中…")).toHaveCount(0);
  await expect(page.locator("strong")).toHaveText(money);
});
test("保存失敗を表示し、空き容量復旧後に進行を維持する", async ({ page }) => {
  await startWithHouse(page, true);
  await page.goto("/");
  await page.getByRole("button", { name: "雇用 0/3" }).click();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      Storage.prototype.setItem = original;
      throw new DOMException("Full", "QuotaExceededError");
    };
  });
  await page.getByRole("button", { name: "畑の管理人を雇用" }).click();
  await page.getByRole("button", { name: "再試行" }).click();
  await page.reload();
  await expect(page.locator("strong")).toHaveText("10 G");
});

test("スマホで里へ進化し、3施設を建設、釣り人が出撃まで担当", async ({
  browser,
}) => {
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await startWithHouse(page);
  await page.goto("/");
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).tap({ timeout: 6000 });
  await tap("経営");
  await tap("スキルツリー");
  await expect(
    page.getByRole("button", { name: "生き物の里を解放" }),
  ).toBeDisabled();
  await page.evaluate(() => {
    window.dispatchEvent(new Event("pagehide"));
    const k = "sprout-legion.save",
      data = JSON.parse(localStorage.getItem(k)!);
    Object.assign(data.state, {
      money: "1500",
      best: 0,
      stock: 10,
      unlocked: ["slime", "mash"],
    });
    data.state.souls.slime = 2;
    data.state.souls.mash = 1;
    data.state.stats.produced = { slime: 12, mash: 2 };
    data.state.stats.enemyKills = { sprig: 10 };
    localStorage.setItem(k, JSON.stringify(data));
  });
  await page.reload();
  await tap("経営");
  await tap("スキルツリー");
  await tap("生き物の里を解放");
  for (const name of ["牧場を解放", "池を解放", "釣り場を解放"])
    await tap(name);
  await tap("里");
  await tap("牧場を建設 160 G");
  await expect(
    page.getByRole("button", { name: "牧場 160 G", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  for (const [i, name] of [
    "牧場 160 G",
    "池 140 G",
    "釣り場 120 G",
  ].entries()) {
    await tap(name);
    await tapFarmTile(page, i + 18);
    await tapFarmTile(page, i + 18);
  }
  await tap("建設を終了");
  await tap("雇用 0/3");
  await tap("釣り人を雇用");
  await tap("閉じる");
  await expect(page.locator("header")).toContainText("軍団 1 体", {
    timeout: 22000,
  });
  await page.reload();
  await tap("経営");
  await tap("里");
  await expect(page.getByRole("dialog")).toContainText("釣り人 1人");
  await page.screenshot({ path: test.info().outputPath("village.png") });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
  await page.close();
});

test("スマホで研究員を雇い、工房で加工・製造して再読込後に出撃", async ({
  browser,
}) => {
  test.setTimeout(90000);
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 360, height: 844 },
  });
  await page.goto("/");
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).tap({ timeout: 6000 });
  await tap("経営");
  await page.evaluate(() => {
    window.dispatchEvent(new Event("pagehide"));
    const key = "sprout-legion.save",
      data = JSON.parse(localStorage.getItem(key)!);
    Object.assign(data.state, {
      advanced: true,
      best: 3,
      unlocked: ["slime", "mash"],
      money: "300",
      stock: 20,
    });
    localStorage.setItem(key, JSON.stringify(data));
  });
  const open = async () => {
    await page.reload();
    await tap("経営");
    await tap("研究");
    await tap("生命研究所へ");
    await expect(page.locator(".life-lab")).toHaveAttribute("open", "");
  };
  await open();
  await tap("住み込み研究員を雇用 120 G");
  await expect(page.getByText(/次の研究に必要なポイントまで約/)).toBeVisible();
  for (const index of [0, 1]) {
    const name = eraButton(index);
    await expect(page.getByRole("button", { name })).toBeEnabled({
      timeout: eraResearch[index] * labRules.period * stepMs + 7000,
    });
    await tap(name);
  }
  await tap("生産");
  const picker = page.getByLabel("生産レシピ");
  await picker.selectOption("queen");
  await expect(
    page.getByRole("button", { name: "祭壇・星の大精霊（回復）を生産" }),
  ).toBeDisabled();
  await expect(
    page.getByText("未来生命工学で解放", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("所持 0個 / 必要 4個")).toBeVisible();
  await expect(page.getByText("不足 4個", { exact: true })).toBeVisible();
  await picker.selectOption("forge");
  const produce = page.getByRole("button", {
    name: "工房・炉心ゴーレム（支援）を生産",
  });
  await expect(produce).toBeDisabled();
  await expect(page.getByText("不足 2個", { exact: true })).toBeVisible();
  await tap("加工へ");
  await tap("部品を加工（素材2）");
  await tap("生産");
  await expect(picker).toHaveValue("forge");
  await expect(produce).toBeDisabled();
  await expect(page.getByText("不足 1個", { exact: true })).toBeVisible();
  await tap("加工へ");
  await tap("部品を加工（素材2）");
  await tap("生産");
  await expect(produce).toBeEnabled();
  await page.screenshot({ path: test.info().outputPath("recipe.png") });
  await produce.tap();
  await open();
  await expect(
    page.getByRole("button", { name: "炉心ゴーレム出撃" }),
  ).toBeEnabled({ timeout: 12000 });
  await tap("炉心ゴーレム出撃");
  await expect(page.locator("header")).toContainText("軍団 1 体");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.close();
});

for (const mobile of [false, true]) {
  test(
    (mobile ? "スマホ" : "PC") + "でガイドに沿って再開・追跡・初勝利・雇用",
    async ({ browser }) => {
      const page = await browser.newPage({
        hasTouch: mobile,
        viewport: mobile
          ? { width: 390, height: 844 }
          : { width: 1280, height: 820 },
      });
      await page.goto("/");
      const click = async (name: string) => {
        const el = page.getByRole("button", { name, exact: true });
        if (mobile) await el.tap();
        else await el.click();
      };
      const canvas = page.locator("canvas"),
        status = page.getByRole("status");
      const plot = async () => {
        await expect(canvas).toBeVisible();
        const box = (await canvas.boundingBox())!,
          z = box.height / 256;
        const x = box.x + (mobile ? box.width / 2 - 16 * z : 112 * z),
          y = box.y + 112 * z;
        if (mobile) await page.touchscreen.tap(x, y);
        else await page.mouse.click(x, y);
      };
      await expect(status).toContainText("種まき");
      await expect(page.locator("button.suggest")).toHaveText("種まき");
      await expect(canvas).toBeVisible();
      await page.screenshot({ path: test.info().outputPath("intro.png") });
      await plot();
      await expect(status).toContainText("水やり");
      await page.reload();
      await expect(page.locator("button.suggest")).toHaveText("水やり");
      await click("水やり");
      await plot();
      await expect(status).toContainText("成長中");
      await expect(page.locator("button.suggest")).toHaveText("収穫", {
        timeout: 12000,
      });
      await click("収穫");
      await plot();
      await expect(status).toContainText("初出撃");
      await expect(status).toContainText("自動戦闘", { timeout: 7000 });
      await page.screenshot({ path: test.info().outputPath("follow.png") });
      if (mobile) {
        await click("農場");
        await expect(status).toContainText("「戦場」");
        await click("戦場");
      }
      await expect(status).toContainText("住宅を建てよう", { timeout: 23000 });
      await click("雇用 0/0");
      await expect(
        page.getByRole("button", { name: "畑の管理人を雇用" }),
      ).toBeDisabled();
      await click("住宅を建てる 30 G");
      await tapFarmTile(page, 33, mobile);
      await expect(page.locator("header strong")).toHaveText("74 G");
      await tapFarmTile(page, 33, mobile);
      await expect(page.locator("header strong")).toHaveText("44 G");
      await click("建設を終了");
      await click("雇用 0/3");
      await expect(page.locator(".panel button.suggest")).toHaveAccessibleName(
        "畑の管理人を雇用",
      );
      await click("畑の管理人を雇用");
      await expect(page.getByRole("dialog")).toContainText("雇用達成");
      await click("閉じる");
      await page.reload();
      await expect(
        page.getByRole("button", { name: "雇用 1/3" }),
      ).toBeVisible();
      await expect(page.locator(".skip")).toHaveCount(0);
      await page.close();
    },
  );
  test(
    (mobile ? "スマホ" : "PC") + "でスキップを保存し操作を制限しない",
    async ({ browser }) => {
      const page = await browser.newPage({
        hasTouch: mobile,
        viewport: mobile
          ? { width: 360, height: 740 }
          : { width: 1280, height: 820 },
      });
      await page.goto("/");
      const skip = page.getByRole("button", {
        name: "チュートリアルをスキップ",
      });
      await expect(page.locator("canvas")).toBeVisible();
      if (mobile) await skip.tap();
      else await skip.click();
      await page.reload();
      await expect(page.locator("canvas")).toBeVisible();
      await expect(skip).toHaveCount(0);
      await expect(page.locator(".suggest")).toHaveCount(0);
      await page.getByRole("button", { name: "経営" }).click();
      await expect(
        page.getByRole("button", { name: "里", exact: true }),
      ).toBeEnabled();
      await page.close();
    },
  );
}

test("スマホの丸アイコンと左右ボタンで1-10と2-1を選び、出撃を開始", async ({
  browser,
}) => {
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 360, height: 740 },
  });
  await page.goto("/");
  await page.locator("canvas").waitFor();
  await page.evaluate(() => {
    window.dispatchEvent(new Event("pagehide"));
    const key = "sprout-legion.save";
    const data = JSON.parse(localStorage.getItem(key)!);
    Object.assign(data.state, { wave: 10, best: 10, tutorial: "skip" });
    data.state.plots[0].stage = "ready";
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  const label = page.locator(".waveLabel");
  await expect(label).toHaveText("Wave 1-10");
  const dots = page.locator(".waveDots li");
  await expect(dots).toHaveCount(10);
  expect((await dots.last().boundingBox())!.width).toBeGreaterThan(
    (await dots.first().boundingBox())!.width,
  );
  await page.getByRole("button", { name: "次のWave" }).tap();
  await expect(label).toHaveText("Wave 2-1");
  await expect(page.getByRole("button", { name: "次のWave" })).toBeDisabled();
  await page.getByRole("button", { name: "前のWave" }).tap();
  await expect(label).toHaveText("Wave 1-10");
  const sortie = page.getByRole("button", { name: "出撃開始", exact: true });
  await expect(sortie).toBeDisabled();
  await page.getByRole("button", { name: "農場", exact: true }).tap();
  await page.getByRole("button", { name: "収穫", exact: true }).tap();
  const box = (await page.locator("canvas").boundingBox())!;
  const zoom = box.height / 256;
  await page.touchscreen.tap(
    box.x + box.width / 2 - 16 * zoom,
    box.y + 112 * zoom,
  );
  await sortie.tap();
  await expect(page.getByRole("button", { name: "前のWave" })).toBeDisabled();
  await expect(page.locator("footer")).toContainText("戦闘中");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.close();
});

test("スマホで満杯でも旧セーブの魂を受け取り、売却後に敵素材を手動回収", async ({
  browser,
}) => {
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  await page.goto("/");
  await page.locator("canvas").waitFor();
  await page.evaluate(() => {
    window.dispatchEvent(new Event("pagehide"));
    const key = "sprout-legion.save";
    const data = JSON.parse(localStorage.getItem(key)!);
    const s = data.state;
    s.stock = 30;
    s.drops = [
      { id: s.nextId++, x: 13, y: 3, soul: null, expires: s.clock + 300 },
      { id: s.nextId++, x: 13, y: 5, soul: "slime", expires: s.clock + 300 },
    ];
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).tap();
  await expect.poll(async () => (await savedState(page)).souls.slime).toBe(1);
  await tap("戦場");
  const box = (await page.locator("canvas").boundingBox())!;
  const zoom = box.height / 256;
  const pickup = (y: number) =>
    page.touchscreen.tap(
      box.x + box.width / 2 + 32 * zoom,
      box.y + (y * 32 + 16) * zoom,
    );
  await pickup(3);
  await expect(page.getByRole("status")).toContainText("倉庫が満杯");
  await tap("経営");
  await tap("在庫");
  await tap("倉庫素材を売却 ＋60 G");
  await tap("閉じる");
  await pickup(3);
  await pickup(5);
  const saved = await page.evaluate(
    () => JSON.parse(localStorage.getItem("sprout-legion.save")!).state,
  );
  expect([saved.stock, saved.souls.slime, saved.drops.length]).toEqual([
    1, 1, 0,
  ]);
  await page.close();
});

test("スマホで空き地を含む栽培指定、種類切替、畑の表示更新", async ({
  browser,
}, testInfo) => {
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  await page.goto("/");
  await page.locator("canvas").waitFor();
  await page.evaluate(() => {
    window.dispatchEvent(new Event("pagehide"));
    const key = "sprout-legion.save",
      data = JSON.parse(localStorage.getItem(key)!);
    data.state.unlocked.push("mash");
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).tap();
  const canvas = page.locator("canvas");
  const bedImage = () =>
    canvas.evaluate((el) => {
      const source = el as HTMLCanvasElement,
        zoom = source.height / 256;
      const sample = document.createElement("canvas");
      sample.width = sample.height = 24;
      sample
        .getContext("2d")!
        .drawImage(
          source,
          source.width / 2 - 28 * zoom,
          100 * zoom,
          24 * zoom,
          24 * zoom,
          0,
          0,
          24,
          24,
        );
      return sample.toDataURL();
    });
  const beforeMode = await bedImage();
  await tap("栽培設定");
  await tap("マッシュを選択");
  await tap("マップで栽培範囲を指定");
  await expect(page.locator(".crop-edit-map")).toBeVisible();
  const picker = page.getByRole("group", { name: "植える種類" });
  await expect(picker.getByRole("button", { name: "ソーン" })).toHaveCount(0);
  await expect(
    picker.getByRole("button", { name: "マッシュ" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect.poll(bedImage).not.toBe(beforeMode);
  const slimeImage = await bedImage();
  const box = (await page.locator("canvas").boundingBox())!,
    zoom = box.height / 256;
  const x = (worldX: number) => box.x + box.width / 2 + (worldX - 128) * zoom;
  const y = (worldY: number) => box.y + worldY * zoom;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: x(78), y: y(88) }],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: x(113), y: y(155) }],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  const plans = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("sprout-legion.save")!).state.plots.map(
      (p: { plan: string }) => p.plan,
    ),
  );
  expect(plans).toEqual(["mash", "slime", "mash", "slime"]);
  await expect.poll(bedImage).not.toBe(slimeImage);
  await picker.getByRole("button", { name: "スライム", exact: true }).tap();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    picker.getByRole("button", { name: "スライム" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.touchscreen.tap(x(112), y(112));
  await expect.poll(bedImage).toBe(slimeImage);
  await page.screenshot({ path: testInfo.outputPath("crop-mode.png") });
  await tap("範囲指定を終了");
  await expect(page.locator(".crop-edit-map")).toHaveCount(0);
  await expect(picker).toHaveCount(0);
  await page.close();
});

test("攻略済みWaveは短い報酬通知を出してそのまま自動周回", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.locator("canvas").waitFor();
  await page.evaluate(() => {
    window.dispatchEvent(new Event("pagehide"));
    const key = "sprout-legion.save",
      data = JSON.parse(localStorage.getItem(key)!);
    const s = data.state;
    Object.assign(s, {
      best: 1,
      awayWave: 0,
      sortieMode: "repeat",
      result: "fight",
      tutorial: "skip",
      money: "50",
    });
    s.units = [
      { id: s.nextId++, crop: "slime", x: 9, y: 4, hp: 12, cool: 8, hit: 0 },
    ];
    // Two foes from this encounter have already been defeated.
    s.money = "60";
    s.enemies = [
      { id: s.nextId++, crop: "slime", x: 10, y: 4, hp: 1, cool: 12, hit: 0 },
    ];
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  await expect(page.locator(".repeat-reward")).toContainText(
    "Wave 1-1 勝利 ＋15 G",
  );
  await expect(page.locator("header strong")).toHaveText("65 G");
  await expect(page.getByRole("region", { name: "初攻略の報酬" })).toHaveCount(
    0,
  );
  await expect(page.locator(".repeat-reward")).toHaveCount(0);
  await expect(page.locator("footer")).toContainText("戦闘中");
});

test("PCの農場で配置をプレビューし、資金不足を表示してから道路を建設", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 820 });
  await startWithHouse(page);
  await page.goto("/");
  const canvas = page.locator("canvas");
  await canvas.waitFor();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const clickTile = async (col: number, row: number) => {
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    const zoom = box.height / 256;
    await page.mouse.click(
      box.x + (col + 0.5) * 32 * zoom,
      box.y + (row + 0.5) * 32 * zoom,
    );
  };
  await button("建設").click();
  await button("住宅 160 G").click();
  await clickTile(2, 1);
  const build = page.getByRole("group", { name: "マップ建設" });
  await expect(build).toContainText("資金が不足しています");
  await expect(button("ここに建設")).toBeDisabled();
  await clickTile(2, 1);
  await expect(page.locator("header strong")).toHaveText("50 G");
  await button("道路 10 G").click();
  await clickTile(2, 1);
  await expect(build).toContainText("同じマスをもう一度押して建設");
  await clickTile(2, 2);
  await expect(page.locator("header strong")).toHaveText("50 G");
  await clickTile(2, 1);
  await clickTile(2, 1);
  await expect(page.locator("header strong")).toHaveText("40 G");
  await clickTile(2, 2);
  await button("ここに建設").click();
  await expect(page.locator("header strong")).toHaveText("30 G");
  await button("施設の管理").click();
  await clickTile(2, 1);
  await expect(build).toContainText("道路 Lv.1");
  await page.reload();
  await button("建設").click();
  await clickTile(2, 1);
  await expect(build).toContainText("道路 Lv.1");
});

test("農場の施設強化と時代研究で外観が更新される", async ({
  browser,
}, testInfo) => {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  await startWithHouse(page);
  await page.goto("/");
  const canvas = page.locator("canvas");
  await canvas.waitFor();
  await page.evaluate(
    (points) => {
      window.dispatchEvent(new Event("pagehide"));
      const key = "sprout-legion.save",
        data = JSON.parse(localStorage.getItem(key)!);
      const s = data.state;
      Object.assign(s, {
        money: "500",
        best: 3,
        advanced: true,
        unlocked: ["slime", "mash"],
        tutorial: "skip",
      });
      Object.assign(s.lab, { scientist: true, points });
      localStorage.setItem(key, JSON.stringify(data));
    },
    eraResearch.reduce((sum, cost) => sum + cost, 0),
  );
  await page.reload();
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).tap();
  const roof = () =>
    canvas.evaluate((el) => {
      const source = el as HTMLCanvasElement,
        zoom = source.height / 256;
      const sample = document.createElement("canvas");
      sample.width = sample.height = 24;
      sample
        .getContext("2d")!
        .drawImage(
          source,
          source.width / 2 + (36 - 128) * zoom,
          128 * zoom,
          24 * zoom,
          24 * zoom,
          0,
          0,
          24,
          24,
        );
      return sample.toDataURL();
    });
  const village = await roof();
  await tap("建設");
  await tapFarmTile(page, 33);
  await tap("強化 160 G");
  await tap("建設を終了");
  await expect.poll(roof).not.toBe(village);
  const upgraded = await roof();
  await tap("経営");
  await tap("研究");
  await tap("生命研究所へ");
  await tap(eraButton(0));
  await tap("閉じる");
  await expect.poll(roof).not.toBe(upgraded);
  const magic = await roof();
  await tap("経営");
  await tap("研究");
  await tap("生命研究所へ");
  await tap(eraButton(1));
  await tap(eraButton(2));
  await tap("閉じる");
  await expect.poll(roof).not.toBe(magic);
  await page.screenshot({ path: testInfo.outputPath("future-farm.png") });
  const future = await roof();
  await page.reload();
  await expect.poll(roof).toBe(future);
  await page.close();
});

test("離席ワーカーで収穫したモンスターと統計がスマホで再読込後も一致する", async ({
  browser,
}) => {
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 360, height: 740 },
  });
  const s = housedGame();
  s.money = "100";
  expect(command(s, { type: "away", wave: 0 })).toBe("");
  expect(command(s, { type: "hire", job: "harvest" })).toBe("");
  expect(command(s, { type: "plant", index: 0 })).toBe("");
  expect(command(s, { type: "water", index: 0 })).toBe("");
  await page.addInitScript(
    (raw) => {
      const key = "sprout-legion.save";
      if (!localStorage.getItem(key)) localStorage.setItem(key, raw);
    },
    encode(s, Date.now() - 120000),
  );
  await page.goto("/");
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).tap();
  await expect(page.locator(".report")).toContainText("図鑑に登録 スライム");
  await expect(page.locator(".milestone-notice")).toHaveCount(0);
  for (let round = 0; round < 2; round++) {
    await tap("経営");
    await tap("図鑑");
    const entry = page.getByRole("article", { name: "スライム", exact: true });
    await expect(entry).toContainText("発見済み");
    await expect(entry.locator(".catalog-new")).toHaveCount(
      round === 0 ? 1 : 0,
    );
    await entry.locator("summary").tap();
    await expect(entry.locator(".catalog-new")).toHaveCount(0);
    await expect(entry.getByText("生産 1 体", { exact: false })).toBeVisible();
    await tap("統計");
    const totals = page.getByRole("region", { name: "累計の統計" });
    await expect(
      totals.getByText("生産", { exact: true }).locator(".."),
    ).toContainText("1 体");
    await totals.getByText("収支の内訳").tap();
    await expect(
      totals.getByText("雇用", { exact: true }).locator(".."),
    ).toContainText("50 G");
    await expect(totals.getByText("種・稚体").locator("..")).toContainText(
      "1 G",
    );
    await expect(page.getByRole("region", { name: "稼働状況" })).toContainText(
      "収穫係",
    );
    if (round === 0) await page.reload();
  }
});

type Spot = { x: number; y: number };

async function strokeInput(page: Page, mobile: boolean) {
  const cdp = mobile ? await page.context().newCDPSession(page) : null;
  const touch = (
    type: "touchStart" | "touchMove" | "touchEnd",
    touchPoints: Spot[],
  ) => cdp!.send("Input.dispatchTouchEvent", { type, touchPoints });
  const down = async (start: Spot) => {
    if (mobile) await touch("touchStart", [start]);
    else {
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
    }
  };
  const move = (next: Spot) =>
    mobile ? touch("touchMove", [next]) : page.mouse.move(next.x, next.y);
  const up = () => (mobile ? touch("touchEnd", []) : page.mouse.up());
  const sweep = async ([start, ...rest]: Spot[]) => {
    await down(start);
    for (const next of rest) await move(next);
    await up();
  };
  return { down, move, up, sweep, touch };
}

const savedState = (page: Page) =>
  page.evaluate(
    () => JSON.parse(localStorage.getItem("sprout-legion.save")!).state,
  );

for (const mobile of [false, true]) {
  const device = mobile ? "スマホ" : "PC";
  for (const automatic of [true, false]) {
    const mode = automatic ? "おまかせ" : "種まき・水やり・収穫";
    test(`${device}で${mode}をなぞり、離す前から通過した畑だけ作業する`, async ({
      browser,
    }) => {
      const page = await browser.newPage({
        hasTouch: mobile,
        viewport: mobile
          ? { width: 360, height: 740 }
          : { width: 1280, height: 820 },
      });
      await page.goto("/");
      const canvas = page.locator("#world canvas");
      await expect(canvas).toBeVisible();
      const press = (name: string) => {
        const button = page.getByRole("button", { name, exact: true });
        return mobile ? button.tap() : button.click();
      };
      await press(automatic ? "おまかせ" : "種まき");
      const box = (await canvas.boundingBox())!;
      const zoom = box.height / 256;
      const center = (col: number, row: number) => ({
        x:
          box.x +
          (mobile
            ? box.width / 2 + (col - 3.5) * 32 * zoom
            : (16 + col * 32) * zoom),
        y: box.y + (16 + row * 32) * zoom,
      });
      const beds = [center(3, 3), center(4, 3), center(4, 4), center(3, 4)];
      const input = await strokeInput(page, mobile);
      const route = [...beds, beds[0]];
      if (mobile && automatic) {
        // An immediate pinch from a bed does not start work.
        await input.down(beds[0]);
        await input.touch("touchStart", [beds[0], beds[2]]);
        await input.touch("touchMove", [beds[1], beds[2]]);
        await input.up();
        expect((await savedState(page)).money).toBe("50");
        await press("農場");
      }
      await input.down(beds[0]);
      await input.move(beds[1]);
      await input.move(beds[2]);
      await expect.poll(async () => (await savedState(page)).money).toBe("47");
      await input.move(beds[1]);
      await input.move(beds[0]);
      expect((await savedState(page)).money).toBe("47");
      if (mobile && automatic) {
        // Switching to pinch keeps the three completed jobs and stops the stroke.
        await input.touch("touchStart", [beds[0], beds[2]]);
        await input.touch("touchMove", [beds[3], beds[2]]);
      }
      await input.up();
      expect((await savedState(page)).money).toBe("47");
      if (mobile && automatic) await press("農場");
      await input.sweep([beds[3]]);
      expect((await savedState(page)).money).toBe("46");

      if (!automatic) await press("水やり");
      await input.sweep(route);
      expect(
        (await savedState(page)).plots.map(
          (plot: { stage: string }) => plot.stage,
        ),
      ).toEqual(Array(4).fill("wet"));
      if (automatic) {
        await input.sweep([beds[0]]);
        await expect(page.getByRole("status")).toContainText("あと約");
        await expect(page.getByRole("status")).toContainText("なぞって収穫", {
          timeout: 10000,
        });
      } else {
        await expect(page.getByRole("status")).toContainText("黄色い枠の仲間", {
          timeout: 10000,
        });
        await press("収穫");
      }
      await input.down(beds[0]);
      for (const bed of route.slice(1)) await input.move(bed);
      await expect(page.locator("header")).toContainText("軍団 4 体");
      await input.up();
      const saved = await savedState(page);
      expect(saved.money).toBe("46");
      expect(saved.stats.produced.slime).toBe(4);
      expect(saved.plots.map((plot: { stage: string }) => plot.stage)).toEqual(
        Array(4).fill("empty"),
      );
      await page.close();
    });
  }

  test(`${device}で敵素材をなぞって回収し、満杯になった時点で止まる`, async ({
    browser,
  }) => {
    const page = await browser.newPage({
      hasTouch: mobile,
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1280, height: 820 },
    });
    const game = initial();
    game.tutorial = "skip";
    game.stock = 28;
    game.drops = [
      { id: game.nextId++, x: 13, y: 5, soul: null, expires: 300 },
      { id: game.nextId++, x: 12, y: 4, soul: null, expires: 300 },
      { id: game.nextId++, x: 13, y: 4, soul: null, expires: 300 },
      { id: game.nextId++, x: 13, y: 3, soul: null, expires: 300 },
    ];
    await page.addInitScript(
      (raw) => {
        const key = "sprout-legion.save";
        if (!localStorage.getItem(key)) {
          const save = JSON.parse(raw);
          save.savedAt = Date.now();
          localStorage.setItem(key, JSON.stringify(save));
        }
      },
      encode(game, 0),
    );
    await page.goto("/");
    const press = (name: string) => {
      const button = page.getByRole("button", { name, exact: true });
      return mobile ? button.tap() : button.click();
    };
    await press("戦場");
    const box = (await page.locator("#world canvas").boundingBox())!;
    const zoom = box.height / 256;
    const drop = (col: number, row: number) => ({
      x: box.x + box.width / 2 + (col - 12) * 32 * zoom,
      y: box.y + (row * 32 + 16) * zoom,
    });
    const input = await strokeInput(page, mobile);
    // A single fast move crosses the material between the two sampled points.
    await input.down(drop(13, 3));
    await input.move(drop(13, 5));
    await expect(page.getByRole("status")).toContainText("倉庫が満杯");
    let saved = await savedState(page);
    expect([saved.stock, saved.souls.slime]).toEqual([30, 0]);
    expect(saved.drops.map((item: { id: number }) => item.id)).toEqual(
      game.drops.slice(0, 2).map((item) => item.id),
    );
    await input.up();

    await press("経営");
    await press("在庫");
    await press("倉庫素材を売却 ＋60 G");
    await press("閉じる");
    await input.down(drop(13, 5));
    await input.move(drop(12, 4));
    saved = await savedState(page);
    expect([saved.stock, saved.souls.slime, saved.drops.length]).toEqual([
      2, 0, 0,
    ]);
    await input.up();
    await page.close();
  });
}

for (const reducedMotion of [false, true]) {
  test(`討伐で資金が即時反映され、${reducedMotion ? "動きを減らす設定でコインは飛ばない" : "コイン演出と効果音が出る"}`, async ({
    browser,
  }) => {
    const page = await browser.newPage({
      viewport: reducedMotion
        ? { width: 360, height: 740 }
        : { width: 1280, height: 820 },
      hasTouch: reducedMotion,
      reducedMotion: reducedMotion ? "reduce" : "no-preference",
    });
    const game = initial();
    game.plots[0].stage = "ready";
    await page.addInitScript(
      (raw) => {
        if (!localStorage.getItem("sprout-legion.save"))
          localStorage.setItem("sprout-legion.save", raw);
        const frequencies: number[] = [];
        const flights: Node[] = [];
        Object.assign(window, { frequencies, flights });
        new MutationObserver((records) => {
          for (const record of records)
            for (const node of record.addedNodes)
              if (
                node instanceof HTMLElement &&
                node.classList.contains("gold-flight")
              )
                flights.push(node);
        }).observe(document, { childList: true, subtree: true });
        const create = AudioContext.prototype.createOscillator;
        AudioContext.prototype.createOscillator = function () {
          const tone = create.call(this);
          const setFrequency = tone.frequency.setValueAtTime.bind(
            tone.frequency,
          );
          tone.frequency.setValueAtTime = (value, time) => {
            frequencies.push(value);
            return setFrequency(value, time);
          };
          return tone;
        };
      },
      encode(game, Date.now()),
    );
    await page.goto("/");
    const canvas = page.locator("#world canvas");
    await expect(canvas).toBeVisible();
    const press = (name: string) => {
      const button = page.getByRole("button", { name, exact: true });
      return reducedMotion ? button.tap() : button.click();
    };
    if (!reducedMotion) {
      await press("保存・案内");
      await press("効果音 OFF");
      await expect(
        page.getByRole("button", { name: "効果音 ON" }),
      ).toHaveAttribute("aria-pressed", "true");
      await press("閉じる");
    }
    await press("収穫");
    const box = (await canvas.boundingBox())!;
    const zoom = box.height / 256;
    const x = box.x + (reducedMotion ? box.width / 2 - 16 * zoom : 112 * zoom);
    const y = box.y + 112 * zoom;
    if (reducedMotion) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await press("戦場");
    const balance = page.locator("header strong");
    await expect(balance).toHaveText("55 G", { timeout: 16000 });
    await expect(page.locator(".gold-gain")).toHaveText("+5 G");
    const played = () =>
      page.evaluate(
        () => (window as unknown as { frequencies: number[] }).frequencies,
      );
    const coins = () =>
      page.evaluate(
        () => (window as unknown as { flights: Node[] }).flights.length,
      );
    if (reducedMotion) {
      expect(await coins()).toBe(0);
      expect(await played()).toEqual([]);
    } else {
      expect(await coins()).toBe(1);
      expect(await played()).toEqual(expect.arrayContaining([150, 205, 1047]));
    }
    await page.screenshot({ path: test.info().outputPath("gold-impact.png") });
    await expect(balance).toHaveText("75 G", { timeout: 20000 });
    await expect(
      page.getByRole("region", { name: "初攻略の報酬" }),
    ).toContainText("＋25 G");
    if (!reducedMotion) {
      expect(await played()).toEqual(expect.arrayContaining([523, 659, 784]));
      await press("保存・案内");
      await press("効果音 ON");
      await expect(
        page.getByRole("button", { name: "効果音 OFF" }),
      ).toHaveAttribute("aria-pressed", "false");
    }
    await page.close();
  });
}

test("スマホで復帰設定を保存し、仲間の補充後に前のWaveを自動周回", async ({
  browser,
}) => {
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 360, height: 740 },
  });
  const game = housedGame();
  Object.assign(game, {
    best: 1,
    wave: 2,
    gateHP: 0,
    result: "lost",
    preparing: true,
  });
  expect(command(game, { type: "hire", job: "farmer" })).toBe("");
  game.plots[0].stage = "ready";
  await page.addInitScript(
    (raw) => {
      if (!localStorage.getItem("sprout-legion.save"))
        localStorage.setItem("sprout-legion.save", raw);
    },
    encode(game, Date.now()),
  );
  await page.goto("/");
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  const open = async () => {
    await btn("雇用 1/3").tap();
    await expect(
      page.getByRole("heading", { name: "畑の管理人 1人" }),
    ).toBeVisible();
    await page.getByText("敗北後の復帰設定", { exact: true }).tap();
  };
  const action = page.getByRole("checkbox", {
    name: "手動の出撃待ちにNPCの自動購入を止める",
  });
  await open();
  await action.check();
  await expect(page.getByText(/種の購入停止中/)).toBeVisible();
  await page.reload();
  await open();
  await expect(action).toBeChecked();
  await action.uncheck();
  await page.getByLabel("再出撃に必要な仲間").selectOption("1");
  await btn("閉じる").tap();
  await btn("前のWave").tap();
  await expect(page.getByLabel("出撃モード")).toHaveValue("repeat");
  await btn("出撃開始").tap();
  await expect(page.locator(".waveLabel")).toHaveText("Wave 1-1");
  await btn("停止予約").tap();
  await expect(
    page.getByText("停止予約中。戦闘終了後に停止します"),
  ).toBeVisible();
  await expect(page.locator("footer")).toContainText("勝利", {
    timeout: 25000,
  });
  await expect(btn("出撃開始")).toBeEnabled();
  await page.close();
});

test("作物研究と畑の管理の達成を順に表示し、再雇用で達成演出を繰り返さない", async ({
  page,
}) => {
  const game = housedGame();
  game.money = "400";
  game.stats.produced.slime = 3;
  game.souls.slime = 1;
  await page.addInitScript(
    (raw) => {
      if (!localStorage.getItem("sprout-legion.save"))
        localStorage.setItem("sprout-legion.save", raw);
    },
    encode(game, Date.now()),
  );
  await page.goto("/");
  const press = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  const milestone = page.locator(".milestone-notice");
  await press("栽培設定");
  await press("マッシュを研究");
  await press("マッシュの栽培を解放");
  await expect(milestone).toContainText("研究完了");
  await expect(milestone).toContainText("マッシュ");
  await press("閉じる");
  await press("雇用 0/3");
  await press("畑の管理人を雇用");
  await expect(milestone).toContainText("自動化達成", { timeout: 10000 });
  await expect(milestone).toContainText("畑の管理を自動化");
  await page.screenshot({
    path: test.info().outputPath("automation-achieved.png"),
  });
  await page.reload();
  await press("雇用 1/3");
  await press("畑の管理人を解雇");
  await press("畑の管理人を雇用");
  await expect(
    page.getByRole("heading", { name: "畑の管理人 1人" }),
  ).toBeVisible();
  await expect(milestone).toHaveCount(0);
});

test("希少種の初発見を表示し、図鑑を確認するまでNEWが残る", async ({
  browser,
}) => {
  const page = await browser.newPage({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  await page.clock.setFixedTime(Date.now());
  const game = initial();
  game.best = 3;
  game.money = "500";
  game.stats.produced.slime = 12;
  game.stats.enemyKills.sprig = 6;
  game.souls.slime = 2;
  expect(command(game, { type: "research", crop: "mash" })).toBe("");
  expect(command(game, { type: "advance" })).toBe("");
  expect(command(game, { type: "study", method: "pier" })).toBe("");
  expect(command(game, { type: "build", kind: "pier", tile: 18 })).toBe("");
  game.seed = 2000;
  game.sites.at(-1)!.batch!.remaining = 15;
  await page.addInitScript(
    (raw) => {
      if (!localStorage.getItem("sprout-legion.save")) {
        const save = JSON.parse(raw);
        save.savedAt = Date.now();
        localStorage.setItem("sprout-legion.save", JSON.stringify(save));
      }
    },
    encode(game, 0),
  );
  await page.goto("/");
  const milestone = page.locator(".milestone-notice");
  await expect(milestone).toContainText("希少種を初発見", { timeout: 15000 });
  await expect(milestone).toContainText("紅蓮鯉");
  await expect(milestone).toHaveCSS("animation-name", "none");
  await page.screenshot({ path: test.info().outputPath("rare-discovery.png") });
  await page.reload();
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).tap();
  await tap("経営");
  await tap("図鑑");
  const card = page.getByRole("article", { name: "紅蓮鯉" });
  await expect(card.locator(".catalog-new")).toHaveText("NEW");
  await expect(
    page.getByRole("progressbar", { name: "図鑑の発見数" }),
  ).toHaveAttribute("value", "1");
  await card.locator("summary").tap();
  await expect(card.locator(".catalog-new")).toHaveCount(0);
  await expect(milestone).toHaveCount(0);
  await page.close();
});

test("スマホで第3章を選び、大きな資金から継続軍団研究を繰り返す", async ({
  browser,
}) => {
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 360, height: 740 },
  });
  const game = initial();
  game.best = 20;
  game.wave = 20;
  game.money = (10n ** 100n).toString();
  game.advanced = true;
  game.unlocked.push("mash");
  Object.assign(game.lab, { scientist: true, era: 3, points: 10 });
  game.skills.push("frontier");
  await page.addInitScript(
    (raw) => {
      if (!localStorage.getItem("sprout-legion.save"))
        localStorage.setItem("sprout-legion.save", raw);
    },
    encode(game, Date.now()),
  );
  await page.goto("/");
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).tap();
  await expect(page.locator("header strong")).toHaveText("1e100 G");
  await tap("次のWave");
  await expect(page.locator(".waveLabel")).toHaveText("Wave 3-1");
  await expect(page.locator(".waveDots li")).toHaveCount(10);
  await tap("経営");
  await tap("研究");
  await tap("研究 4000 G");
  await tap("研究 48000 G");
  await expect(
    page.getByRole("heading", { name: /継続軍団研究/ }),
  ).toContainText("Lv.2");
  const stored = await page.evaluate(
    () => JSON.parse(localStorage.getItem("sprout-legion.save")!).state,
  );
  expect(stored.money).toBe((10n ** 100n - 52000n).toString());
  expect(stored.frontierLevel).toBe(2);
  await page.reload();
  await expect(page.locator(".waveLabel")).toHaveText("Wave 3-1");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    360,
  );
  await page.close();
});

for (const mobile of [false, true]) {
  test(`${mobile ? "スマホ" : "PC"}で大軍の収穫個体を描画し、後半Waveの群れを表示する`, async ({
    browser,
  }) => {
    const page = await browser.newPage({
      hasTouch: mobile,
      reducedMotion: "reduce",
      viewport: mobile
        ? { width: 360, height: 740 }
        : { width: 1280, height: 820 },
    });
    const s = initial();
    s.best = 50;
    s.tutorial = "skip";
    command(s, { type: "selectWave", wave: 51 });
    for (let i = 0; i < 140; i++) s.units.push(newAlly(s, "slime", 8, 4));
    s.plots[0].stage = "ready";
    await page.addInitScript(
      (raw) => {
        const key = "sprout-legion.save";
        if (!localStorage.getItem(key)) {
          const save = JSON.parse(raw);
          save.savedAt = Date.now();
          localStorage.setItem(key, JSON.stringify(save));
        }
      },
      encode(s, 0),
    );
    await page.goto("/");
    const press = (name: string) => {
      const button = page.getByRole("button", { name, exact: true });
      return mobile ? button.tap() : button.click();
    };
    await press("農場");
    await press("収穫");
    const canvas = page.locator("#world canvas");
    const drawInTransit = () =>
      canvas.evaluate((el, phone) => {
        const source = el as HTMLCanvasElement;
        const zoom = source.height / 256;
        const left = phone ? source.width / 2 - 128 * zoom : 0;
        const sample = document.createElement("canvas");
        sample.width = 68;
        sample.height = 36;
        const ctx = sample.getContext("2d", { willReadFrequently: true })!;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(
          source,
          left + 145 * zoom,
          102 * zoom,
          68 * zoom,
          36 * zoom,
          0,
          0,
          68,
          36,
        );
        const colors = ctx.getImageData(0, 0, 68, 36).data;
        for (let offset = 0; offset < colors.length; offset += 4) {
          if (
            colors[offset] === 178 &&
            colors[offset + 1] === 233 &&
            colors[offset + 2] === 94
          )
            return true;
        }
        return false;
      }, mobile);
    expect(await drawInTransit()).toBe(false);
    await tapFarmTile(page, 27, mobile);
    await expect.poll(drawInTransit, { intervals: [80, 80, 120] }).toBe(true);
    await expect(page.locator("header")).toContainText("軍団 141 体");
    await expect(page.locator(".waveLabel")).toHaveText("Wave 6-1");
    await expect(page.getByText("範囲攻撃あり")).toBeVisible();
    await press("出撃開始");
    await expect(page.locator("footer")).toContainText(/敵\s*20/);
    await expect(page.getByText("範囲攻撃あり")).toBeVisible();
    await page.close();
  });
}

test("非常に先のWaveでも離席の候補を有限に表示し、通算番号で選べる", async ({
  page,
}) => {
  const game = initial();
  game.best = 1_000_000;
  game.wave = 1_000_001;
  game.preparing = true;
  await page.addInitScript(
    (raw) => {
      if (!localStorage.getItem("sprout-legion.save"))
        localStorage.setItem("sprout-legion.save", raw);
    },
    encode(game, Date.now()),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "保存・案内", exact: true }).click();
  const wave = page.getByLabel("離席中の戦闘");
  await expect(wave.locator("option")).toHaveCount(32);
  await page.getByLabel("攻略済みの通算Wave番号").fill("701");
  await page.getByRole("button", { name: "このWaveを離席中に周回" }).click();
  await expect(wave).toHaveValue("701");
  await page.reload();
  await page.getByRole("button", { name: "保存・案内", exact: true }).click();
  await expect(wave).toHaveValue("701");
  await expect(wave.locator("option")).toHaveCount(33);
});

for (const mobile of [false, true]) {
  test(`${mobile ? "スマホ" : "PC"}でスキルツリーが右に分岐し、実績による解放を再読込できる`, async ({
    browser,
  }, info) => {
    const page = await browser.newPage({
      hasTouch: mobile,
      viewport: mobile
        ? { width: 360, height: 740 }
        : { width: 1280, height: 820 },
    });
    const game = initial();
    game.money = "300";
    game.stats.produced.slime = 16;
    game.souls.slime = 1;
    game.stats.enemyKills.sprig = 6;
    await page.addInitScript(
      (raw) => {
        const key = "sprout-legion.save";
        if (!localStorage.getItem(key)) {
          const save = JSON.parse(raw);
          save.savedAt = Date.now();
          localStorage.setItem(key, JSON.stringify(save));
        }
      },
      encode(game, 0),
    );
    await page.goto("/");
    const press = (name: string) => {
      const button = page.getByRole("button", { name, exact: true });
      return mobile ? button.tap() : button.click();
    };
    const open = async () => {
      await press("経営");
      await press("スキルツリー");
    };
    await open();
    const tree = page.getByRole("region", { name: "スキルツリー" });
    const root = page.getByRole("heading", { name: "小さな農場", exact: true });
    const tools = page.getByRole("heading", {
      name: "農具の改良",
      exact: true,
    });
    expect((await tools.boundingBox())!.x).toBeGreaterThan(
      (await root.boundingBox())!.x,
    );
    await expect(tree.locator(".skill-edge")).toHaveCount(12);
    const view = tree.getByLabel("スキルの枝");
    const zoom = tree.getByLabel("表示倍率");
    await expect(zoom).toHaveText("100%");
    const box = (await view.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const nodeWidth = (await root.boundingBox())!.width;
    if (mobile) {
      const cdp = await page.context().newCDPSession(page);
      const touch = (type: "touchStart" | "touchMove", spread: number) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: [
            { x: x - spread, y, id: 1 },
            { x: x + spread, y, id: 2 },
          ],
        });
      await touch("touchStart", 44);
      await touch("touchMove", 66);
      await expect
        .poll(async () => (await root.boundingBox())!.width)
        .toBeGreaterThan(nodeWidth);
      await touch("touchMove", 30);
      await expect
        .poll(async () => (await root.boundingBox())!.width)
        .toBeLessThan(nodeWidth);
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await cdp.detach();
    } else {
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, -160);
      await expect
        .poll(async () => (await root.boundingBox())!.width)
        .toBeGreaterThan(nodeWidth);
      await page.mouse.wheel(0, 180);
      await expect
        .poll(async () => (await root.boundingBox())!.width)
        .toBeLessThan(nodeWidth);
      await view.evaluate((element) => element.scrollTo(0, 0));
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y - 100, { steps: 5 });
      await page.mouse.up();
      expect(
        await view.evaluate((element) => element.scrollTop),
      ).toBeGreaterThan(60);
    }
    await press("全体表示");
    await expect(zoom).not.toHaveText("100%");
    expect(
      await view.evaluate(
        (element) => element.scrollHeight - element.clientHeight,
      ),
    ).toBeLessThanOrEqual(1);
    await page.screenshot({ path: info.outputPath("skill-tree-fit.png") });
    await press("スキルツリーを拡大");
    await expect(page.getByRole("button", { name: "池を解放" })).toBeDisabled();
    await expect(tools.locator("..")).toContainText(
      "スライムの魂 所持 1 / 必要 1",
    );
    await press("農具の改良を解放");
    const guard = page
      .getByRole("heading", { name: "弾力のある体" })
      .locator("..");
    await expect(guard).toContainText("スライムの魂 所持 0 / 必要 3");
    await expect(guard.getByRole("button")).toBeDisabled();
    await press("生き物の里を解放");
    const saved = await savedState(page);
    expect(saved.best).toBe(0);
    expect(saved.skills).toContain("farmTools");
    expect([saved.money, saved.souls.slime]).toEqual(["210", 0]);
    expect(saved.advanced).toBe(true);
    await page.reload();
    await open();
    await expect(tools.locator("..")).toContainText("解放済み");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(mobile ? 360 : 1280);
    await page.screenshot({ path: info.outputPath("skill-tree.png") });
    await page.close();
  });
}

test("スマホのドラッグ後に画面の高さが変わっても戦場側に留まる", async ({
  browser,
}) => {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  await page.goto("/");
  const canvas = page.locator("#world canvas");
  await expect(canvas).toBeVisible();
  const image = () =>
    canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL());
  const farm = await image();
  const box = (await canvas.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  for (const [type, x] of [
    ["touchStart", 320],
    ["touchMove", 55],
    ["touchEnd", null],
  ] as const) {
    await cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x === null ? [] : [{ x, y: Math.round(box.y + 45) }],
    });
  }
  await expect.poll(image).not.toBe(farm);
  const battle = await image();
  for (const height of [780, 844]) {
    await page.setViewportSize({ width: 390, height });
    await expect
      .poll(async () => (await canvas.boundingBox())?.height)
      .toBe(box.height + height - 844);
  }
  await expect.poll(image).toBe(battle);
  await page.close();
});
