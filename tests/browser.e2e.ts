import { eras, labRules, research as eraResearch } from "../src/content/life";
import { stepMs } from "../src/content/rules";
import { test, expect, type Page } from "@playwright/test";
import { newAlly } from "../src/core/allies";
import { command, initial } from "../src/core/game";
import { decode, encode } from "../src/persistence/save";
import { resume } from "../src/persistence/away";
const exactButton = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const pickSkill = (
  page: Page,
  name: string,
  method: "click" | "tap" = "click",
) =>
  page
    .locator(".skill-node")
    .getByRole("button", { name, exact: true })
    [method]();

async function setMode(page: Page, text: string) {
  await exactButton(page, "出撃モード").click();
  await page
    .getByRole("dialog", { name: "出撃モードを選択" })
    .getByRole("button", { name: new RegExp("^" + text) })
    .click();
}
async function useControl(page: Page, label: string, method: "click" | "tap") {
  if (
    label.endsWith("を解放") &&
    (await page.getByRole("region", { name: "スキルツリー" }).count())
  ) {
    await pickSkill(page, label.slice(0, -3), method);
  }
  const away = exactButton(page, "離席リザルトを閉じる");
  if (await away.isVisible()) await away[method]();
  if (label === "スキルツリー") {
    await page
      .getByRole("navigation", { name: "主要メニュー" })
      .getByRole("button", { name: "研究", exact: true })
      [method]();
    return;
  }
  const primary = page.getByRole("navigation", { name: "主要メニュー" });
  const panel = page.locator(".side-panel");
  if (label === "農場" || label === "戦場") {
    const map = exactButton(page, "マップ");
    if ((await map.getAttribute("aria-expanded")) !== "true")
      await map[method]();
  }
  if (
    /^雇用 \d+\/\d+$/.test(label) ||
    label === "栽培設定" ||
    label === "保存・案内"
  ) {
    label = label.startsWith("雇用")
      ? "NPC雇用"
      : label === "保存・案内"
        ? "設定・保存"
        : label;
    if (
      !(await panel.getByRole("button", { name: label, exact: true }).count())
    ) {
      await primary
        .getByRole("button", { name: "経営", exact: true })
        [method]();
    }
  }
  const shortcuts: Record<string, string> = {
    在庫: "倉庫",
    統計: "経営統計",
    里: "生き物の里",
  };
  if (
    (label in shortcuts || ["NPC雇用", "採掘所", "生産施設"].includes(label)) &&
    !(await panel.getByRole("button", { name: label, exact: true }).count()) &&
    !(await panel.locator(".management-grid").count())
  ) {
    await primary.getByRole("button", { name: "経営", exact: true })[method]();
  }
  if (await panel.locator(".management-grid").count()) {
    if (
      label === "研究" &&
      !(await panel.getByRole("button", { name: "研究", exact: true }).count())
    ) {
      await exactButton(page, "倉庫")[method]();
    } else label = shortcuts[label] ?? label;
  }
  if (label === "水やり" || label === "種まき") {
    const work = exactButton(page, "作業");
    if ((await work.getAttribute("aria-pressed")) !== "true")
      await work[method]();
    return;
  }
  if (label === "収穫") label = "回収";
  if (label === "停止予約") label = "出撃停止";
  if (label === "建設を終了") label = "建設モードを終了";
  if (label === "範囲指定を終了") label = "栽培範囲指定を終了";
  const inside = panel.getByRole("button", { name: label, exact: true });
  await (
    (await inside.count()) && label !== "経営"
      ? inside
      : exactButton(page, label)
  )[method]();
}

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
    game.sortieStopped = true;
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
      await expect(exactButton(page, "出撃モード")).toContainText("自動攻略");
      await setMode(page, "1戦のみ");
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      const gold = page.locator("strong");
      await useControl(page, "農場", "click");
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
      await useControl(page, "農場", "click");
      await page.waitForTimeout(150);
      await useControl(page, "種まき", "click");
      await tap();
      await expect(gold).toHaveText("49 G");
      await useControl(page, "水やり", "click");
      await tap();
      await expect(page.getByRole("status")).toContainText("成長中");
      await expect(page.getByRole("status")).toContainText("「回収」", {
        timeout: 10000,
      });
      await useControl(page, "収穫", "click");
      await tap();
      await expect(page.locator("footer")).toContainText("移動 1");
      await useControl(page, "戦場", "click");
      await expect(page.locator("footer")).toContainText("移動 0");
      await page.screenshot({ path: test.info().outputPath("battle.png") });
      const harvestTop = () =>
        button("回収").evaluate(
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
      await expect(page.locator(".waveLabel")).toHaveText("Wave 1-2");
      await useControl(page, "農場", "click");
      await useControl(page, "種まき", "click");
      await tap();
      await expect(gold).toHaveText("73 G");
      await expect(page.locator("footer")).toContainText("勝利");

      const press = async (name: string) =>
        mobile ? button(name).tap() : button(name).click();
      await useControl(page, "経営", "click");
      await useControl(page, "統計", "click");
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
      await useControl(page, "図鑑", "click");
      const slimeEntry = page.getByRole("article", {
        name: "スライム",
        exact: true,
      });
      await expect(slimeEntry).toContainText("発見済み");
      await expect(slimeEntry.getByText("HP", { exact: true })).toBeHidden();
      await expect(slimeEntry).toBeVisible();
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
          .toBeLessThanOrEqual(844);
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
  Object.assign(game, {
    best: 1,
    wave: 2,
    money: "74",
    tutorial: "manual",
    sortieMode: "single",
  });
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
  await useControl(page, "前のWave", "click");
  await expect(page.locator(".waveLabel")).toHaveText("Wave 1-1");
  await expect(button("出撃開始")).toBeDisabled();

  await useControl(page, "農場", "click");
  const box = (await page.locator("canvas").boundingBox())!;
  const zoom = box.height / 256;
  const plot = () => page.mouse.click(box.x + 112 * zoom, box.y + 112 * zoom);
  await useControl(page, "種まき", "click");
  await plot();
  await useControl(page, "水やり", "click");
  await plot();
  await expect(status).toContainText("回収", { timeout: 20000 });
  await useControl(page, "収穫", "click");
  await plot();
  await expect(button("出撃開始")).toBeEnabled();
  await useControl(page, "出撃開始", "click");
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
  await useControl(page, "収穫", "tap");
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
  await setMode(page, "1戦のみ");
  const box = (await canvas.boundingBox())!;
  const tend = async (name: string) => {
    await useControl(page, name, "click");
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
  await expect(page.getByRole("status")).toContainText("「回収」", {
    timeout: 10000,
  });
  // All four beds must have finished growing before the first harvest.
  await page.waitForTimeout(500);
  await tend("収穫");
  // The core test bounds the fight in game ticks. Here rendering and scheduling
  // can delay the DOM update, so wait for this encounter's terminal state.
  await expect(page.locator("footer")).toContainText(/勝利|敗北/, {
    timeout: 15000,
  });
  await expect(page.locator("footer")).toContainText("勝利");
  await useControl(page, "出撃モード", "click");
  await page
    .getByRole("dialog", { name: "出撃モードを選択" })
    .getByRole("button", { name: /同じWaveを周回/ })
    .click();
  await useControl(page, "前のWave", "click");
  await useControl(page, "出撃開始", "click");
  await expect(page.locator("header")).toContainText("軍団 4 体");
  const funds = async () =>
    Number((await page.locator("strong").innerText()).split(" ")[0]);
  await expect.poll(funds, { timeout: 100000 }).toBeGreaterThanOrEqual(165);
  await useControl(page, "建設", "click");
  await useControl(page, "住宅 30 G", "click");
  await tapFarmTile(page, 33, false);
  await tapFarmTile(page, 33, false);
  await useControl(page, "建設を終了", "click");
  await useControl(page, "雇用 0/3", "click");
  await useControl(page, "畑の管理人を雇用", "click");
  await expect(page.getByRole("dialog")).toContainText("種まき・水やり・収穫");
  await useControl(page, "閉じる", "click");
  await expect(page.locator("footer")).toContainText(/移動 [1-9]/, {
    timeout: 25000,
  });
  await page.screenshot({ path: test.info().outputPath("staff.png") });
  await expect.poll(funds, { timeout: 60000 }).toBeGreaterThanOrEqual(65);
  await useControl(page, "栽培設定", "click");
  await useControl(page, "マッシュを研究", "click");
  await useControl(page, "マッシュの栽培を解放", "click");
  await useControl(page, "閉じる", "click");
  await useControl(page, "栽培設定", "click");
  await useControl(page, "マッシュを選択", "click");
  await useControl(page, "マップで栽培範囲を指定", "click");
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
  await useControl(page, "範囲指定を終了", "click");
  await useControl(page, "雇用 1/3", "click");
  await useControl(page, "畑の管理人を解雇", "click");
  await useControl(page, "閉じる", "click");
  await expect(page.locator(".hud")).toContainText("NPC 0/0");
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
  await useControl(page, "雇用 0/3", "tap");
  await tap("畑の管理人を雇用");
  await tap("畑の管理人を雇用");
  await expect(page.getByRole("alert")).toContainText("資金");
  await tap("畑の管理人を解雇");
  await tap("閉じる");
  await expect(page.locator("strong")).toHaveText("10 G");
  await useControl(page, "栽培設定", "tap");
  await tap("ソーンを研究");
  await pickSkill(page, "ソーンの栽培", "tap");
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
  await setMode(page, "1戦のみ");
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
  await useControl(page, "建設を終了", "tap");
  const plot = () => tapFarmTile(page, 27);
  await useControl(page, "種まき", "tap");
  await plot();
  await useControl(page, "水やり", "tap");
  await plot();
  await expect(page.getByRole("status")).toContainText("「回収」", {
    timeout: 9000,
  });
  await useControl(page, "収穫", "tap");
  await plot();
  await expect(page.locator("header")).toContainText("軍団 1 体");
  await expect(page.locator("strong")).toHaveText("54 G", { timeout: 25000 });
  await useControl(page, "雇用 0/3", "tap");
  await tap("回収係を雇用 40 G");
  await expect(
    page.getByRole("button", { name: "回収係を解雇" }),
  ).toBeVisible();
  await tap("閉じる");
  await useControl(page, "経営", "tap");
  await useControl(page, "在庫", "tap");
  await expect(page.getByRole("dialog")).toContainText(
    /倉庫 [1-9]\d*（上限なし）/,
    {
      timeout: 23000,
    },
  );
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
  await useControl(page, "雇用 0/3", "tap");
  await tap("畑の管理人を雇用");
  await tap("閉じる");
  await page.reload();
  await expect(page.locator("strong")).toHaveText("10 G");
  await useControl(page, "保存・案内", "tap");
  await tap("今すぐ保存");
  const file = page.waitForEvent("download");
  await tap("JSONを書き出す");
  const path = await (await file).path();
  page.on("dialog", (d) => d.accept());
  await tap("データを初期化");
  await expect(page.locator("strong")).toHaveText("50 G");
  await useControl(page, "保存・案内", "tap");
  await page.locator("input[type=file]").setInputFiles(path!);
  await expect(page.locator("strong")).toHaveText("10 G");
  await useControl(page, "保存・案内", "tap");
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
  await expect(page.locator(".away-result")).toContainText("最大24時間", {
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
  await useControl(page, "雇用 0/3", "click");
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

test("スマホで里へ進化し、加工場で釣り具を生産して釣り人が出撃まで担当", async ({
  browser,
}) => {
  test.setTimeout(100000);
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
  await useControl(page, "経営", "tap");
  await useControl(page, "スキルツリー", "tap");
  await pickSkill(page, "生き物の里", "tap");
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
      stock: 40,
      unlocked: ["slime", "mash"],
    });
    data.state.souls.slime = 2;
    data.state.souls.mash = 1;
    data.state.stats.produced = { slime: 12, mash: 2 };
    data.state.stats.enemyKills = { sprig: 10 };
    localStorage.setItem(k, JSON.stringify(data));
  });
  await page.reload();
  await useControl(page, "経営", "tap");
  await useControl(page, "スキルツリー", "tap");
  await useControl(page, "生き物の里を解放", "tap");
  for (const name of ["牧場を解放", "池を解放", "釣り場を解放"])
    await useControl(page, name, "tap");
  await useControl(page, "里", "tap");
  await tap("牧場を建設 160 G");
  await expect(
    page.getByRole("button", { name: "牧場 160 G", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  for (const [i, name] of [
    "牧場 160 G",
    "池 140 G",
    "釣り場 120 G",
    "加工場 100 G",
  ].entries()) {
    await tap(name);
    await tapFarmTile(page, i + 18);
    await tapFarmTile(page, i + 18);
  }
  await useControl(page, "建設を終了", "tap");
  await useControl(page, "経営", "tap");
  await useControl(page, "生産施設", "tap");
  await tap("次回の生産を停止");
  const factory = page.getByRole("region", { name: "加工場 マス 22" });
  await factory.getByLabel("生産レシピ").selectOption("gear");
  await tap("再開");
  await tap("閉じる");
  await useControl(page, "雇用 0/3", "tap");
  await tap("釣り人を雇用");
  await tap("閉じる");
  await expect(page.locator("header")).toContainText("軍団 1 体", {
    timeout: 22000,
  });
  await page.reload();
  await useControl(page, "経営", "tap");
  await useControl(page, "里", "tap");
  await expect(page.getByRole("dialog")).toContainText("釣り人 1人");
  await page.screenshot({ path: test.info().outputPath("village.png") });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
  await page.close();
});

test("スマホで研究員を雇い、時代研究から独立生産施設を解放", async ({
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
  await useControl(page, "経営", "tap");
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
    await useControl(page, "経営", "tap");
    await useControl(page, "研究", "tap");
    await tap("生命研究所へ");
    await expect(page.locator(".life-lab")).toHaveAttribute("open", "");
  };
  await open();
  const heading = page.locator(".side-panel > .panel-heading b");
  const preview = page.locator(".life-lab").getByText(/^次の時代で解放/);
  await expect(heading).toHaveText("里");
  await expect(preview).toContainText("祭壇");
  await tap("住み込み研究員を雇用 120 G");
  await expect(page.getByText(/次の研究に必要なポイントまで約/)).toBeVisible();
  for (const index of [0, 1]) {
    const name = eraButton(index);
    await expect(page.getByRole("button", { name })).toBeEnabled({
      timeout: eraResearch[index] * labRules.period * stepMs + 7000,
    });
    await tap(name);
    await expect(preview).not.toContainText("加工場");
    await expect(preview).toContainText(index === 0 ? "製造工房" : "培養施設");
    await expect(preview).toContainText(
      index === 0 ? "部品レシピ" : "培養液レシピ",
    );
  }
  await expect(page.locator(".life-lab")).toContainText(
    "新規生産・加工は「経営 → 生産施設」",
  );
  await useControl(page, "生産施設", "tap");
  await expect(heading).toHaveText("生産施設");
  await expect(
    page.getByRole("button", { name: /製造工房を建てる/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /加工場を建てる/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /培養施設を建てる/ }),
  ).toHaveCount(0);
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
      await setMode(page, "1戦のみ");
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
      await expect(page.locator("button.suggest")).toHaveAccessibleName("作業");
      await expect(canvas).toBeVisible();
      await page.screenshot({ path: test.info().outputPath("intro.png") });
      await useControl(page, "種まき", mobile ? "tap" : "click");
      await plot();
      await expect(status).toContainText("水やり");
      await page.reload();
      await expect(page.locator("button.suggest")).toHaveAccessibleName("作業");
      await useControl(page, "水やり", mobile ? "tap" : "click");
      await plot();
      await expect(status).toContainText("成長中");
      await expect(page.locator("button.suggest")).toHaveAccessibleName(
        "回収",
        {
          timeout: 12000,
        },
      );
      await useControl(page, "収穫", mobile ? "tap" : "click");
      await plot();
      await expect(status).toContainText("初出撃");
      await expect(status).toContainText("自動戦闘", { timeout: 7000 });
      await page.screenshot({ path: test.info().outputPath("follow.png") });
      if (mobile) {
        await useControl(page, "農場", mobile ? "tap" : "click");
        await expect(status).toContainText("「戦場」");
        await useControl(page, "戦場", mobile ? "tap" : "click");
      }
      await expect(status).toContainText("住宅を建てよう", { timeout: 23000 });
      await useControl(page, "雇用 0/0", mobile ? "tap" : "click");
      await expect(
        page.getByRole("button", { name: "畑の管理人を雇用" }),
      ).toBeDisabled();
      await click("住宅を建てる 30 G");
      await tapFarmTile(page, 33, mobile);
      await expect(page.locator("header strong")).toHaveText("74 G");
      await tapFarmTile(page, 33, mobile);
      await expect(page.locator("header strong")).toHaveText("44 G");
      await useControl(page, "建設を終了", mobile ? "tap" : "click");
      await useControl(page, "雇用 0/3", mobile ? "tap" : "click");
      await expect(
        page.locator(".side-panel button.suggest"),
      ).toHaveAccessibleName("畑の管理人を雇用");
      await click("畑の管理人を雇用");
      await expect(page.getByRole("dialog")).toContainText("雇用達成");
      await click("閉じる");
      await page.reload();
      await expect(page.locator(".hud")).toContainText(/NPC [01]\/1/);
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
        page.getByRole("button", { name: "生き物の里", exact: true }),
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
    Object.assign(data.state, {
      wave: 10,
      best: 10,
      tutorial: "skip",
      sortieStopped: true,
    });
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
  await useControl(page, "農場", "tap");
  await useControl(page, "収穫", "tap");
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

test("スマホで旧セーブの魂を受け取り、旧容量を超えて手動回収と売却", async ({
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
  await useControl(page, "戦場", "tap");
  const box = (await page.locator("canvas").boundingBox())!;
  const zoom = box.height / 256;
  const pickup = (y: number) =>
    page.touchscreen.tap(
      box.x + box.width / 2 + 32 * zoom,
      box.y + (y * 32 + 16) * zoom,
    );
  await pickup(3);
  await expect.poll(async () => (await savedState(page)).stock).toBe(31);
  await useControl(page, "経営", "tap");
  await useControl(page, "在庫", "tap");
  await tap("倉庫素材を売却 ＋62 G");
  await tap("閉じる");
  await pickup(3);
  await pickup(5);
  const saved = await page.evaluate(
    () => JSON.parse(localStorage.getItem("sprout-legion.save")!).state,
  );
  expect([saved.stock, saved.souls.slime, saved.drops.length]).toEqual([
    0, 1, 0,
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
  await useControl(page, "栽培設定", "tap");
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
  await useControl(page, "範囲指定を終了", "tap");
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
  await useControl(page, "建設", "click");
  await useControl(page, "住宅 160 G", "click");
  await clickTile(2, 1);
  const build = page.getByRole("group", { name: "マップ建設" });
  await expect(build).toContainText("資金が不足しています");
  await expect(button("ここに建設")).toBeDisabled();
  await clickTile(2, 1);
  await expect(page.locator("header strong")).toHaveText("50 G");
  await useControl(page, "道路 10 G", "click");
  await clickTile(2, 1);
  await expect(build).toContainText("同じマスをもう一度押して建設");
  await clickTile(2, 2);
  await expect(page.locator("header strong")).toHaveText("50 G");
  await clickTile(2, 1);
  await clickTile(2, 1);
  await expect(page.locator("header strong")).toHaveText("40 G");
  await clickTile(2, 2);
  await useControl(page, "ここに建設", "click");
  await expect(page.locator("header strong")).toHaveText("30 G");
  await useControl(page, "施設の管理", "click");
  await clickTile(2, 1);
  await expect(build).toContainText("道路 Lv.1");
  await page.reload();
  await useControl(page, "建設", "click");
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
  await useControl(page, "建設を終了", "tap");
  await expect.poll(roof).not.toBe(village);
  const upgraded = await roof();
  await useControl(page, "経営", "tap");
  await useControl(page, "研究", "tap");
  await tap("生命研究所へ");
  await tap(eraButton(0));
  await tap("閉じる");
  await expect.poll(roof).not.toBe(upgraded);
  const magic = await roof();
  await useControl(page, "経営", "tap");
  await useControl(page, "研究", "tap");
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
  await expect(page.locator(".away-result")).toContainText("生産");
  await exactButton(page, "離席リザルトを閉じる").tap();
  await expect(page.locator(".milestone-notice")).toHaveCount(0);
  for (let round = 0; round < 2; round++) {
    await useControl(page, "経営", "tap");
    await useControl(page, "図鑑", "tap");
    const entry = page.getByRole("article", { name: "スライム", exact: true });
    await expect(entry).toContainText("発見済み");
    await expect(entry.locator(".catalog-new")).toHaveCount(
      round === 0 ? 1 : 0,
    );
    await entry.locator("summary").tap();
    await expect(entry.locator(".catalog-new")).toHaveCount(0);
    await expect(entry.getByText("生産 1 体", { exact: false })).toBeVisible();
    await useControl(page, "統計", "tap");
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
  {
    const mode = "作業・回収";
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
      await useControl(page, "種まき", mobile ? "tap" : "click");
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
      if (mobile) {
        // An immediate pinch from a bed does not start work.
        await input.down(beds[0]);
        await input.touch("touchStart", [beds[0], beds[2]]);
        await input.touch("touchMove", [beds[1], beds[2]]);
        await input.up();
        expect((await savedState(page)).money).toBe("50");
        await useControl(page, "農場", "click");
      }
      await input.down(beds[0]);
      await input.move(beds[1]);
      await input.move(beds[2]);
      await expect.poll(async () => (await savedState(page)).money).toBe("47");
      await input.move(beds[1]);
      await input.move(beds[0]);
      expect((await savedState(page)).money).toBe("47");
      if (mobile) {
        // Switching to pinch keeps the three completed jobs and stops the stroke.
        await input.touch("touchStart", [beds[0], beds[2]]);
        await input.touch("touchMove", [beds[3], beds[2]]);
      }
      await input.up();
      expect((await savedState(page)).money).toBe("47");
      if (mobile) await useControl(page, "農場", "click");
      await input.sweep([beds[3]]);
      expect((await savedState(page)).money).toBe("46");

      await input.sweep(route);
      expect(
        (await savedState(page)).plots.map(
          (plot: { stage: string }) => plot.stage,
        ),
      ).toEqual(Array(4).fill("wet"));
      await input.sweep([beds[0]]);
      await expect(page.getByRole("status")).toContainText("あと約");
      await expect(page.getByRole("status")).toContainText("黄色い枠の仲間", {
        timeout: 25000,
      });
      await useControl(page, "収穫", mobile ? "tap" : "click");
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

  test(`${device}で敵素材をなぞって回収し、旧倉庫枠を超えて入庫する`, async ({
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
    await useControl(page, "戦場", "click");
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
    await expect.poll(async () => (await savedState(page)).stock).toBe(31);
    let saved = await savedState(page);
    expect(saved.drops.map((item: { id: number }) => item.id)).toEqual([
      game.drops[1].id,
    ]);
    await input.up();
    await input.down(drop(12, 4));
    await input.up();
    saved = await savedState(page);
    expect([saved.stock, saved.souls.slime, saved.drops.length]).toEqual([
      32, 0, 0,
    ]);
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
    await setMode(page, "1戦のみ");
    const canvas = page.locator("#world canvas");
    await expect(canvas).toBeVisible();
    const press = (name: string) => {
      const button = page.getByRole("button", { name, exact: true });
      return reducedMotion ? button.tap() : button.click();
    };
    if (!reducedMotion) {
      await useControl(page, "保存・案内", "click");
      await expect(
        page.getByRole("button", { name: "効果音 ON" }),
      ).toHaveAttribute("aria-pressed", "true");
      await press("閉じる");
    }
    await useControl(page, "農場", "click");
    await useControl(page, "収穫", "click");
    const box = (await canvas.boundingBox())!;
    const zoom = box.height / 256;
    const x = box.x + (reducedMotion ? box.width / 2 - 16 * zoom : 112 * zoom);
    const y = box.y + 112 * zoom;
    if (reducedMotion) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await useControl(page, "戦場", "click");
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
    expect(await coins()).toBe(reducedMotion ? 0 : 1);
    expect(await played()).toEqual(expect.arrayContaining([150, 205, 1047]));
    await page.screenshot({ path: test.info().outputPath("gold-impact.png") });
    await expect(balance).toHaveText("75 G", { timeout: 20000 });
    await expect(
      page.getByRole("region", { name: "初攻略の報酬" }),
    ).toContainText("＋25 G");
    if (!reducedMotion) {
      expect(await played()).toEqual(expect.arrayContaining([523, 659, 784]));
      await useControl(page, "保存・案内", "click");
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
    sortieMode: "single",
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
    await useControl(page, "雇用 1/3", "tap");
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
  await useControl(page, "閉じる", "tap");
  await useControl(page, "前のWave", "tap");
  await expect(exactButton(page, "出撃モード")).toContainText("1戦のみ");
  await useControl(page, "出撃開始", "tap");
  await expect(page.locator(".waveLabel")).toHaveText("Wave 1-1");
  await useControl(page, "停止予約", "tap");
  await expect(
    page.getByText("戦闘終了後に停止", { exact: true }),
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
  await useControl(page, "栽培設定", "click");
  await press("マッシュを研究");
  await useControl(page, "マッシュの栽培を解放", "click");
  await expect(milestone).toContainText("研究完了");
  await expect(milestone).toContainText("マッシュ");
  await press("閉じる");
  await useControl(page, "雇用 0/3", "click");
  await press("畑の管理人を雇用");
  await expect(milestone).toContainText("自動化達成", { timeout: 10000 });
  await expect(milestone).toContainText("畑の管理を自動化");
  await page.screenshot({
    path: test.info().outputPath("automation-achieved.png"),
  });
  await page.reload();
  await useControl(page, "雇用 1/3", "click");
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
  await useControl(page, "経営", "tap");
  await useControl(page, "図鑑", "tap");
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
  await useControl(page, "経営", "tap");
  await useControl(page, "研究", "tap");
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
    await useControl(page, "農場", "click");
    await useControl(page, "収穫", "click");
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
  await useControl(page, "保存・案内", "click");
  const wave = page.getByLabel("離席中の戦闘");
  await expect(wave.locator("option")).toHaveCount(32);
  await page.getByLabel("攻略済みの通算Wave番号").fill("701");
  await page.getByRole("button", { name: "このWaveを離席中に周回" }).click();
  await expect(wave).toHaveValue("701");
  await page.reload();
  await useControl(page, "保存・案内", "click");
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
      await useControl(page, "経営", "click");
      await useControl(page, "スキルツリー", mobile ? "tap" : "click");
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
    const method = mobile ? "tap" : "click";
    const details = page.getByRole("region", { name: "選択した研究" });
    await expect(details).toHaveCount(0);
    await pickSkill(page, "池", method);
    await expect(
      details.getByRole("button", { name: "池を解放" }),
    ).toBeDisabled();
    await pickSkill(page, "農具の改良", method);
    await expect(details).toContainText("スライムの魂 所持 1 / 必要 1");
    await press("農具の改良を解放");
    await pickSkill(page, "弾力のある体", method);
    await expect(details).toContainText("スライムの魂 所持 0 / 必要 3");
    await expect(
      details.getByRole("button", { name: "弾力のある体を解放" }),
    ).toBeDisabled();
    await useControl(page, "生き物の里を解放", method);
    const saved = await savedState(page);
    expect(saved.best).toBe(0);
    expect(saved.skills).toContain("farmTools");
    expect([saved.money, saved.souls.slime]).toEqual(["210", 0]);
    expect(saved.advanced).toBe(true);
    await page.reload();
    await open();
    await pickSkill(page, "農具の改良", method);
    await expect(details).toContainText("解放済み");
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
      .toBe(Math.min(height - 270, 540));
  }
  await expect.poll(image).toBe(battle);
  await page.close();
});

for (const mobile of [false, true]) {
  test.describe(mobile ? "スマホのミッション" : "PCのミッション", () => {
    test.use({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1280, height: 820 },
      hasTouch: mobile,
    });
    test("通常・特別報酬、ショップ購入・使用と再読み込み", async ({ page }) => {
      const game = initial();
      game.tutorial = "skip";
      game.stats.produced.slime = 10;
      game.best = 1;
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
      const activate = (button: ReturnType<Page["getByRole"]>) =>
        mobile ? button.tap() : button.click();
      await page.goto("/");
      const entry = page.getByRole("button", {
        name: /ミッション、未受取 3件/,
      });
      await activate(entry);
      const dialog = page.getByRole("dialog", { name: "ミッション" });
      await activate(
        dialog.getByRole("button", { name: "最初の仲間の報酬を受取" }),
      );
      await expect(
        dialog.getByText("通常（受取済み）", { exact: false }),
      ).toHaveCount(1);
      await expect(
        dialog.getByText("特別（受取済み）", { exact: false }),
      ).toHaveCount(1);
      await activate(dialog.getByRole("button", { name: /実績/ }));
      await expect(
        dialog.getByRole("heading", { name: /芽スライムの群れ.*Lv1/ }),
      ).toBeVisible();
      await expect(
        dialog.getByRole("heading", { name: /門を守る軍団.*Lv0/ }),
      ).toBeVisible();
      await activate(dialog.getByRole("button", { name: "一括受取" }));
      await expect(dialog.getByRole("status")).toHaveText(
        "4件の報酬を受け取りました",
      );
      await activate(dialog.getByRole("button", { name: "芽吹きショップ" }));
      const shop = page.getByRole("dialog", { name: "芽吹きショップ" });
      await expect(shop.getByText("芽吹きメダル 6枚")).toBeVisible();
      await activate(
        shop.getByRole("button", { name: "豊穣の秘薬を購入 2枚" }),
      );
      await expect(shop.getByText("芽吹きメダル 4枚")).toBeVisible();
      await activate(shop.getByRole("button", { name: "豊穣の秘薬を使用" }));
      await activate(shop.getByRole("button", { name: "豊穣の秘薬を使用" }));
      await expect(
        shop.locator("section").filter({ hasText: "豊穣の秘薬" }),
      ).toContainText(/残り 19分|残り 20分/);
      const beforeReload = await page.evaluate(() => Date.now());
      await page.clock.setFixedTime(beforeReload - 3_600_000);
      await page.reload();
      await activate(
        page.getByRole("button", { name: "ミッション", exact: true }),
      );
      await expect(
        dialog.getByText("通常（受取済み）", { exact: false }),
      ).toHaveCount(2);
      await expect(
        dialog.getByRole("button", { name: "一括受取" }),
      ).toBeDisabled();
      await activate(dialog.getByRole("button", { name: "芽吹きショップ" }));
      await expect(
        shop.getByRole("button", { name: "豊穣の秘薬を使用" }),
      ).toBeDisabled();
      await expect(
        shop.locator("section").filter({ hasText: "豊穣の秘薬" }),
      ).toContainText("効果中");
      await expect(
        shop.locator("section").filter({ hasText: "豊穣の秘薬" }),
      ).toContainText(/残り 19分|残り 20分/);
      await page.clock.setFixedTime(beforeReload + 1_201_000);
      await expect(
        shop.locator("section").filter({ hasText: "豊穣の秘薬" }),
      ).toContainText("効果なし");
    });
  });
}

for (const mobile of [false, true]) {
  test.describe(mobile ? "スマホのボスタップ" : "PCのボスタップ", () => {
    test.use({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1280, height: 820 },
      hasTouch: mobile,
    });
    test("カメラ操作では攻撃せず、敵タップと永続強化を保存する", async ({
      page,
    }) => {
      const game = initial();
      game.best = 9;
      game.awayWave = 0;
      game.money = "500";
      game.tutorial = "skip";
      command(game, { type: "wave", wave: 10 });
      const boss = game.enemies.find((e) => e.enemy === "warden")!;
      const id = Math.ceil(game.nextId / 5) * 5;
      Object.assign(boss, { id, x: 12, y: 3.5, hp: 2, cool: 1000 });
      game.nextId = id + 1;
      game.enemies = [boss];
      const ally = newAlly(game, "slime", 12, 3.5);
      ally.cool = 1000;
      game.units.push(ally);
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
      const activate = (button: ReturnType<Page["getByRole"]>) =>
        mobile ? button.tap() : button.click();
      const save = () =>
        page.evaluate(
          () => JSON.parse(localStorage.getItem("sprout-legion.save")!).state,
        );
      await page.goto("/");
      await useControl(page, "戦場", mobile ? "tap" : "click");
      const canvas = page.locator("canvas");
      await canvas.scrollIntoViewIfNeeded();
      const box = (await canvas.boundingBox())!;
      const x = Math.round(box.x + box.width / 2);
      const y = Math.round(box.y + box.height / 2);
      if (mobile) {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ x, y }],
        });
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [
            { x, y },
            { x: x + 45, y },
          ],
        });
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [
            { x: x - 20, y },
            { x: x + 65, y },
          ],
        });
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
        });
      } else {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 70, y, { steps: 5 });
        await page.mouse.up();
      }
      expect((await save()).stats.tapKills).toBe(0);
      await useControl(page, "戦場", mobile ? "tap" : "click");
      const position = { x: box.width / 2, y: box.height / 2 };
      if (mobile) await canvas.tap({ position });
      else await canvas.click({ position });
      await expect.poll(async () => (await save()).stats.tapKills).toBe(1);
      expect((await save()).best).toBe(10);

      await activate(page.getByRole("button", { name: "経営", exact: true }));
      await activate(
        page.getByRole("button", { name: "永続強化", exact: true }),
      );
      const panel = page.getByRole("dialog", { name: "永続強化" });
      await expect(panel.getByText("討伐の証 1 pt")).toBeVisible();
      await activate(panel.getByRole("button", { name: "味方の最大HPを強化" }));
      await expect(panel.getByText("討伐の証 0 pt")).toBeVisible();
      await activate(panel.getByRole("button", { name: /タップ攻撃を研究/ }));
      expect((await save()).renown).toMatchObject({
        levels: { hp: 1 },
        tapLevel: 1,
      });
      await page.reload();
      await activate(page.getByRole("button", { name: "経営", exact: true }));
      await activate(
        page.getByRole("button", { name: "永続強化", exact: true }),
      );
      await expect(panel.getByText("討伐の証 0 pt")).toBeVisible();
    });
  });
}

for (const mobile of [false, true]) {
  test.describe(mobile ? "スマホの採掘所" : "PCの採掘所", () => {
    test.use({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1280, height: 820 },
      hasTouch: mobile,
    });
    test("建設直後の自動稼働、離席入金、採掘係の廃止", async ({ page }) => {
      const game = housedGame();
      game.tutorial = "skip";
      game.best = 1;
      game.awayWave = 0;
      game.money = "100";
      await page.addInitScript(
        (raw) => {
          const key = "sprout-legion.save";
          const current = localStorage.getItem(key);
          const age = sessionStorage.getItem("mine-test-away");
          if (!current || age) {
            const save = JSON.parse(current ?? raw);
            save.savedAt = Date.now() - Number(age ?? 0);
            localStorage.setItem(key, JSON.stringify(save));
            sessionStorage.removeItem("mine-test-away");
          }
        },
        encode(game, 0),
      );
      const press = (name: string | RegExp) => {
        const button = page.getByRole("button", { name, exact: true });
        return mobile ? button.tap() : button.click();
      };
      const away = async (ms: number) => {
        await page.evaluate(
          (age) => sessionStorage.setItem("mine-test-away", String(age)),
          ms,
        );
        await page.reload();
      };
      const openMines = async () => {
        await useControl(page, "経営", "click");
        await useControl(page, "採掘所", "click");
      };
      await page.goto("/");
      await openMines();
      await press("採掘所を建てる 32 G");
      await tapFarmTile(page, 18, mobile);
      await press("ここに建設");
      await useControl(page, "建設を終了", "click");
      await openMines();
      const mine = page
        .locator("section.economy-card")
        .filter({ hasText: "採掘所 Lv.1" });
      await expect(mine).toContainText("累計 0 G");
      await expect(mine).toContainText("自動採掘中");
      await expect(mine.getByRole("button", { name: "採掘開始" })).toHaveCount(
        0,
      );
      await away(42000);
      await expect(page.locator("header strong")).toHaveText("70 G");
      await openMines();
      await expect(mine).toContainText("累計 2 G");
      await expect(mine).toContainText("自動採掘中");
      await expect(page.getByRole("button", { name: /採掘係/ })).toHaveCount(0);
      await away(42000);
      await expect
        .poll(async () => Number((await savedState(page)).stats.income.mining))
        .toBe(4);
    });
  });
}

for (const mobile of [false, true]) {
  test.describe(mobile ? "スマホの物流" : "PCの物流", () => {
    test.use({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1280, height: 820 },
      hasTouch: mobile,
    });
    test("複数回収係と最低保管数を操作し、再読み込み後も維持する", async ({
      page,
    }) => {
      const game = housedGame();
      game.tutorial = "skip";
      game.best = 1;
      game.awayWave = 0;
      game.advanced = true;
      game.money = "1000";
      game.studies = ["pond"];
      expect(command(game, { type: "build", kind: "pond", tile: 18 })).toBe("");
      game.money = "300";
      game.stock = 50;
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
      const press = (name: string | RegExp) => {
        const button = page.getByRole("button", { name, exact: true });
        return mobile ? button.tap() : button.click();
      };
      await page.goto("/");
      await useControl(page, "雇用 0/3", "click");
      await press("回収係を雇用 40 G");
      await press("回収係を雇用 48 G");
      await expect(
        page.getByRole("button", { name: "回収係 2を解雇" }),
      ).toBeVisible();
      await press("回収係 2を解雇");
      await press("閉じる");
      await useControl(page, "経営", "click");
      const panel = page.getByRole("dialog");
      await useControl(page, "在庫", "click");
      await expect(panel).toContainText("倉庫 50（上限なし）");
      const settings = panel
        .locator(".facility")
        .filter({ has: page.getByRole("heading", { name: /敵素材 50/ }) });
      await settings
        .getByRole("spinbutton", { name: "敵素材の最低保管数" })
        .fill("35");
      const save = settings.getByRole("button", { name: "保管数を保存" });
      if (mobile) await save.tap();
      else await save.click();
      await press("敵素材の自動販売 OFF");
      await expect(page.locator("header strong")).toHaveText("242 G");
      await page.reload();
      await useControl(page, "雇用 1/3", "click");
      await expect(
        page.getByRole("button", { name: "回収係を解雇", exact: true }),
      ).toBeVisible();
      await press("閉じる");
      await useControl(page, "経営", "click");
      await useControl(page, "在庫", "click");
      await expect(panel).toContainText("倉庫 35（上限なし）");
      await expect(
        panel.getByRole("spinbutton", { name: "敵素材の最低保管数" }),
      ).toHaveValue("35");
      await useControl(page, "里", "click");
      const detail = panel.getByText("素材配分の設定", { exact: true });
      if (mobile) await detail.tap();
      else await detail.click();
      await panel.getByLabel("生産優先度").selectOption("low");
      expect(
        (await savedState(page)).sites.find(
          (site: { kind: string }) => site.kind === "pond",
        ).batch.priority,
      ).toBe("low");
    });
  });
}

for (const mobile of [false, true]) {
  test.describe(mobile ? "スマホの独立生産" : "PCの独立生産", () => {
    test.use({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1280, height: 820 },
      hasTouch: mobile,
    });
    test("建設とレシピ設定、加工品の離席入庫、専任NPC雇用", async ({
      page,
    }) => {
      const game = housedGame();
      game.best = 3;
      game.awayWave = 0;
      game.advanced = true;
      game.lab.era = 3;
      game.lab.scientist = true;
      game.money = "300";
      game.stock = 10;
      game.feed = 60;
      game.tutorial = "skip";
      await page.addInitScript(
        (raw) => {
          const key = "sprout-legion.save";
          const current = localStorage.getItem(key);
          const age = sessionStorage.getItem("factory-test-away");
          if (!current || age) {
            const save = JSON.parse(current ?? raw);
            save.savedAt = Date.now() - Number(age ?? 0);
            localStorage.setItem(key, JSON.stringify(save));
            sessionStorage.removeItem("factory-test-away");
          }
        },
        encode(game, 0),
      );
      const press = (name: string) => {
        const button = page.getByRole("button", { name, exact: true });
        return mobile ? button.tap() : button.click();
      };
      const open = async () => {
        await useControl(page, "経営", "click");
        await useControl(page, "生産施設", "click");
      };
      await page.goto("/");
      await open();
      const checkLayout = async () => {
        const list = page.getByRole("region", {
          name: "生産施設",
          exact: true,
        });
        expect(
          await list.evaluate((el) => {
            const controls = Array.from(el.querySelectorAll("button, select"));
            return (
              el.scrollWidth <= el.clientWidth &&
              controls.every(
                (control) =>
                  control.scrollWidth <= control.clientWidth &&
                  control.scrollHeight <= control.clientHeight,
              )
            );
          }),
        ).toBe(true);
      };
      const heading = page.locator(".side-panel > .panel-heading b");
      for (const name of ["在庫", "里", "生産施設"]) {
        await press(name);
        await expect(heading).toHaveText(name);
        await expect(exactButton(page, name)).toHaveAttribute(
          "aria-pressed",
          "true",
        );
      }
      await checkLayout();
      await press("加工場を建てる 100 G");
      await tapFarmTile(page, 18, mobile);
      await press("ここに建設");
      await useControl(page, "建設を終了", "click");
      await open();
      const factory = page.getByRole("region", { name: "加工場 マス 19" });
      await checkLayout();
      await factory.getByLabel("生産レシピ").selectOption("fluid");
      await press("生産開始");
      await expect(factory).toContainText("生産中");
      await page.evaluate(() =>
        sessionStorage.setItem("factory-test-away", "12000"),
      );
      await page.reload();
      await expect.poll(async () => (await savedState(page)).lab.fluid).toBe(1);
      await open();
      await expect(factory.getByLabel("生産レシピ")).toHaveValue("fluid");
      await press("専任NPCの雇用へ");
      await press("加工係を雇用");
      expect(
        (await savedState(page)).workers.some(
          (w: { job: string }) => w.job === "processor",
        ),
      ).toBe(true);
    });

    test("基礎加工を停止・切り替え、離席中に釣り具を自動入庫する", async ({
      page,
    }) => {
      const game = housedGame();
      Object.assign(game, {
        best: 3,
        awayWave: 0,
        advanced: true,
        money: "800",
        stock: 6,
        feed: 60,
        tutorial: "skip",
      });
      expect(
        command(game, { type: "build", kind: "processor", tile: 18 }),
      ).toBe("");
      game.studies.push("pier");
      expect(command(game, { type: "build", kind: "pier", tile: 19 })).toBe("");
      await page.addInitScript(
        (raw) => {
          const key = "sprout-legion.save";
          const age = sessionStorage.getItem("basic-processing-away");
          const current = localStorage.getItem(key);
          if (!current || age) {
            const snapshot = JSON.parse(current ?? raw);
            snapshot.savedAt = Date.now() - Number(age ?? 0);
            localStorage.setItem(key, JSON.stringify(snapshot));
            sessionStorage.removeItem("basic-processing-away");
          }
        },
        encode(game, 0),
      );
      const use = (name: string) =>
        useControl(page, name, mobile ? "tap" : "click");
      const open = async () => {
        await use("経営");
        await use("生産施設");
      };
      const away = async () => {
        await page.evaluate(() =>
          sessionStorage.setItem("basic-processing-away", "13000"),
        );
        await page.reload();
      };
      await page.goto("/");
      await use("経営");
      await use("里");
      await use("釣具1で釣る");
      await expect(page.getByRole("alert")).toContainText("釣り具が足りません");
      await use("加工へ");
      const factory = page.getByRole("region", { name: "加工場 マス 19" });
      await expect(factory).toContainText("完成品の保管枠待ち");
      await expect(
        factory.getByRole("button", { name: "生産開始" }),
      ).toHaveCount(0);
      await use("次回の生産を停止");
      await factory.getByLabel("生産レシピ").selectOption("gear");
      await expect(factory).toContainText("釣り具 1個（1秒・自動加工）");
      await away();
      expect((await savedState(page)).gear).toBe(0);
      await open();
      await use("再開");
      await away();
      await expect.poll(async () => (await savedState(page)).gear).toBe(6);
      expect((await savedState(page)).stock).toBe(0);
      expect((await savedState(page)).workers).toHaveLength(0);
      await use("経営");
      await use("里");
      await use("釣具1で釣る");
      expect((await savedState(page)).gear).toBe(5);
    });
  });
}

for (const mobile of [false, true]) {
  test(`7.5-F ${mobile ? "スマホ" : "PC"}の施設作業・Waveとモード・音設定・離席結果`, async ({
    browser,
  }) => {
    const page = await browser.newPage({
      viewport: mobile
        ? { width: 360, height: 800 }
        : { width: 1440, height: 900 },
      hasTouch: mobile,
    });
    const game = initial();
    game.tutorial = "skip";
    game.best = 2;
    game.wave = 2;
    game.sortieStopped = true;
    expect(command(game, { type: "build", kind: "mine", tile: 21 })).toBe("");
    await page.addInitScript(
      (raw) => {
        const key = "sprout-legion.save";
        const age = Number(sessionStorage.getItem("test-away-75f") || 0);
        if (!localStorage.getItem(key) || age) {
          const save = JSON.parse(localStorage.getItem(key) || raw);
          save.savedAt = Date.now() - age;
          localStorage.setItem(key, JSON.stringify(save));
          sessionStorage.removeItem("test-away-75f");
        }
      },
      encode(game, 0),
    );
    await page.goto("/");
    const press = (label: string) =>
      useControl(page, label, mobile ? "tap" : "click");
    await expect(page.locator("#world canvas")).toBeVisible();
    await expect(page.locator(".away-result")).toHaveCount(0);
    await press("出撃モード");
    await page.getByRole("button", { name: /自動攻略 勝利すると/ }).click();
    await press("前のWave");
    await expect(exactButton(page, "出撃モード")).toContainText("自動攻略");
    const saved = await savedState(page);
    expect([saved.wave, saved.sortieMode, saved.sortieStopped]).toEqual([
      1,
      "advance",
      true,
    ]);

    await press("作業");
    expect((await savedState(page)).money).toBe(game.money);
    await tapFarmTile(page, 21, mobile);
    expect(
      (await savedState(page)).sites.find(
        (site: { tile: number }) => site.tile === 21,
      )?.mine.cycle,
    ).toBeTruthy();
    await press("作業・回収モードを終了");
    await tapFarmTile(page, 21, mobile);
    await expect(
      page.getByRole("dialog", { name: "経営パネル" }),
    ).toContainText("採掘中");
    await press("閉じる");
    await press("保存・案内");
    await press("効果音 ON");
    await expect(exactButton(page, "効果音 OFF")).toBeVisible();
    await page.evaluate(() => {
      window.dispatchEvent(new Event("pagehide"));
      const key = "sprout-legion.save";
      const data = JSON.parse(localStorage.getItem(key)!);
      const mine = data.state.sites.find(
        (site: { tile: number }) => site.tile === 21,
      ).mine;
      mine.cycle = { left: 200, duration: 200, gold: 2 };
      localStorage.setItem(key, JSON.stringify(data));
      sessionStorage.setItem("test-away-75f", "180000");
    });
    await page.reload();
    const report = page.getByRole("dialog", { name: "おかえりなさい！" });
    await expect(report).toContainText("離席時間 3分", { timeout: 20000 });
    await expect(report).toContainText("+8 G");
    await exactButton(page, "離席リザルトを閉じる").click();
    await page.reload();
    await expect(report).toHaveCount(0);
    await press("保存・案内");
    await expect(exactButton(page, "効果音 OFF")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(mobile ? 360 : 1440);
    await page.close();
  });
}

for (const mobile of [false, true]) {
  test(`7.5-F追加 ${mobile ? "スマホ" : "PC"}の詳細ヒント、作業モード、実績一覧`, async ({
    browser,
  }) => {
    const page = await browser.newPage({
      viewport: mobile
        ? { width: 360, height: 800 }
        : { width: 1280, height: 820 },
      hasTouch: mobile,
    });
    await page.goto("/");
    await expect(page.locator("#world canvas")).toBeVisible();
    const build = exactButton(page, "建設");
    await build.click();
    const road = page.getByRole("button", { name: /^道路 / });
    const tooltip = page.getByRole("tooltip");
    if (mobile) {
      await road.scrollIntoViewIfNeeded();
      const box = (await road.boundingBox())!;
      const input = await strokeInput(page, true);
      await input.down({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
      await expect(tooltip).toContainText("NPCの移動経路");
      await input.up();
      await expect(road).toHaveAttribute("aria-pressed", "false");
      await expect(page.locator("header strong")).toHaveText("50 G");
      await road.tap();
      await tapFarmTile(page, 18, true);
      await expect(exactButton(page, "ここに建設")).toBeEnabled();
      const map = (await page.locator("#world canvas").boundingBox())!;
      const z = map.height / 256;
      await input.down({
        x: map.x + map.width / 2 - 48 * z,
        y: map.y + 80 * z,
      });
      await expect(tooltip).toContainText("配置先");
      await input.up();
      await expect(page.locator("header strong")).toHaveText("50 G");
      await expect(exactButton(page, "ここに建設")).toBeEnabled();
    } else {
      await road.hover();
      await expect(tooltip).toContainText("NPCの移動経路");
    }
    await exactButton(page, "建設モードを終了").click();
    const work = exactButton(page, "作業");
    const base = await work.evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    await work.click();
    await expect(work).toHaveAttribute("aria-pressed", "true");
    expect(
      await work.evaluate((el) => getComputedStyle(el).backgroundColor),
    ).not.toBe(base);

    if (mobile) {
      const canvas = page.locator("#world canvas");
      const box = (await canvas.boundingBox())!;
      const z = box.height / 256;
      const input = await strokeInput(page, true);
      await input.down({
        x: box.x + box.width / 2 - 16 * z,
        y: box.y + 112 * z,
      });
      await expect(tooltip).toContainText("畑で仲間を育成");
      await input.up();
      await expect(page.locator("header strong")).toHaveText("50 G");
      await tapFarmTile(page, 27, true);
      await expect(page.locator("header strong")).toHaveText("49 G");
    }

    await exactButton(page, "ミッション").click();
    const dialog = page.getByRole("dialog", { name: "ミッション" });
    await dialog.getByRole("button", { name: "実績" }).click();
    await expect(
      dialog.getByRole("heading", { name: /芽スライムの群れ.*Lv0/ }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("heading", { name: /門を守る軍団.*Lv0/ }),
    ).toBeVisible();
    await dialog.getByText("全レベルの目標と報酬").first().click();
    await expect(
      dialog.getByText(/芽スライムの群れ Lv10 · 3,500体/),
    ).toBeVisible();
    await page.close();
  });
}

for (const mobile of [false, true]) {
  test(`G2-A ${mobile ? "スマホ" : "PC"}の攻撃表示・研究上限・敗北復帰`, async ({
    browser,
  }) => {
    const page = await browser.newPage({
      hasTouch: mobile,
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1280, height: 820 },
    });
    const method = mobile ? "tap" : "click";
    const press = (name: string) => useControl(page, name, method);
    const game = initial();
    Object.assign(game, {
      advanced: true,
      best: 30,
      frontierLevel: 2,
      sortieStopped: true,
    });
    Object.assign(game.lab, { era: 3, scientist: true, points: 5 });
    await page.addInitScript(
      (raw) => {
        const key = "sprout-legion.save";
        if (!localStorage.getItem(key)) {
          const data = JSON.parse(raw);
          data.savedAt = Date.now();
          localStorage.setItem(key, JSON.stringify(data));
        }
      },
      encode(game, 0),
    );
    await page.goto("/");
    await press("里");
    await expect(page.getByText(/岩イノシシ.*等倍攻撃 36/)).toBeVisible();
    await press("閉じる");
    await press("経営");
    await press("倉庫");
    await press("研究");
    await expect(page.getByText(/スライム.*等倍攻撃 20/)).toBeVisible();
    await press("閉じる");
    await page.evaluate(() => {
      window.dispatchEvent(new Event("pagehide"));
      const key = "sprout-legion.save";
      const data = JSON.parse(localStorage.getItem(key)!);
      Object.assign(data.state, {
        best: 550,
        wave: 551,
        frontierLevel: 53,
        result: "lost",
        gateHP: 0,
        preparing: false,
        sortieStopped: false,
        restart: 1,
        awayWave: 550,
        recovery: { mode: "fallback", minimum: 100 },
      });
      data.savedAt = Date.now() - 310_000;
      localStorage.setItem(key, JSON.stringify(data));
    });
    await page.reload();
    const report = page.getByRole("dialog", { name: "おかえりなさい！" });
    await expect(report).toContainText("必要 100 体に対し待機中の最大 0 体");
    await exactButton(page, "離席リザルトを閉じる")[method]();
    await expect(page.getByRole("status")).toContainText(
      "出撃可能 0 体 / 必要 100 体",
    );
    await press("雇用 0/3");
    await page.getByText("敗北後の復帰設定", { exact: true })[method]();
    await expect(
      page.getByText("待機中の最大 0 体。", { exact: false }),
    ).toBeVisible();
    const minimum = page.getByLabel("再出撃に必要な仲間");
    await expect(minimum).toHaveValue("100");
    await exactButton(page, "初期値の4体に戻す")[method]();
    await expect(minimum).toHaveValue("4");
    await press("閉じる");
    await press("経営");
    await press("倉庫");
    await press("研究");
    await expect(
      page.getByText("能力上限に達し、次の研究で戦力が上がりません"),
    ).toBeVisible();
    await expect(exactButton(page, "継続軍団研究")).toBeDisabled();
    await page.close();
  });
}

for (const mobile of [false, true]) {
  test(`G2-B ${mobile ? "スマホ" : "PC"}の離席進捗・計算中の再読み込み`, async ({
    browser,
  }) => {
    const page = await browser.newPage({
      hasTouch: mobile,
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1280, height: 820 },
    });
    try {
      const s = initial();
      s.best = 1;
      s.money = "100";
      expect(command(s, { type: "build", kind: "mine", tile: 18 })).toBe("");
      expect(command(s, { type: "stopSortie" })).toBe("");
      await page.addInitScript(
        (raw) => {
          const key = "sprout-legion.save";
          if (!localStorage.getItem(key)) localStorage.setItem(key, raw);
          if (sessionStorage.getItem("g2b-reloaded")) return;
          // Hold the real worker's final message for one navigation; progress
          // messages still come from the simulation.
          const NativeWorker = window.Worker;
          window.Worker = class extends NativeWorker {
            set onmessage(handler: Worker["onmessage"]) {
              super.onmessage = (event) => {
                if (event.data.type !== "result") handler?.call(this, event);
              };
            }
          };
        },
        encode(s, Date.now() - 86_401_000),
      );
      await page.goto("/");
      const modal = page.getByRole("dialog", { name: "保存・復帰" });
      const progress = modal.getByRole("progressbar");
      await expect(modal).toContainText("離席時間 24時間");
      await expect
        .poll(async () => Number(await progress.getAttribute("value")))
        .toBeGreaterThan(0);
      await page.keyboard.press("Escape");
      await expect(modal).toBeVisible();
      await page.keyboard.press("Tab");
      const backgroundButton = page.locator(".main-menu button").first();
      await backgroundButton.evaluate((button) =>
        (button as HTMLElement).focus(),
      );
      await expect(backgroundButton).not.toBeFocused();
      await page.evaluate(() => sessionStorage.setItem("g2b-reloaded", "1"));
      await expect(page.locator(".away-result")).toHaveCount(0);
      await page.reload();
      const report = page.getByRole("dialog", { name: "おかえりなさい！" });
      await expect(report).toContainText("+4320 G", { timeout: 30000 });
      const money = await page.locator("strong").innerText();
      await page.reload();
      await expect(page.locator("strong")).toHaveText(money);
      await expect(report).toHaveCount(0);
    } finally {
      await page.close();
    }
  });
}

test("里のミッションは条件閲覧では進まず、解放後の報酬は一度だけ", async ({
  page,
}) => {
  const game = initial();
  game.tutorial = "skip";
  game.best = 1;
  game.stats.automationReached = true;
  game.stats.produced.slime = 6;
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
  const missions = () =>
    page.getByRole("button", { name: /^ミッション/ }).click();
  const card = page.locator(".mission-card").filter({ hasText: "生き物の里" });
  const next = page
    .locator(".mission-card")
    .filter({ hasText: "研究のはじまり" });
  await useControl(page, "里", "click");
  await exactButton(page, "里の解放条件をスキルツリーで確認").click();
  await pickSkill(page, "生き物の里");
  await expect(exactButton(page, "生き物の里を解放")).toBeEnabled();
  await missions();
  await expect(card).toContainText("「研究」で「生き物の里」を解放しよう。");
  await expect(card).toContainText("進捗 0 / 1");
  await expect(next).toContainText("前のメインミッション達成で解放");
  await useControl(page, "スキルツリー", "click");
  await useControl(page, "生き物の里を解放", "click");
  await missions();
  await expect(card).toContainText("達成・未受取");
  await expect(next).toContainText("進捗 0 / 1");
  await exactButton(page, "生き物の里の報酬を受取").click();
  await expect(card).toContainText("受取済み");
  await page.reload();
  await missions();
  await expect(card).toContainText("受取済み");
  await expect(card.getByRole("button")).toHaveCount(0);
  const state = await savedState(page);
  expect([state.stock, state.shop.medals]).toEqual([2, 3]);
});

for (const [width, height] of [
  [1212, 799],
  [390, 844],
  [844, 390],
  [740, 360],
]) {
  test(`初勝利後の案内と次戦の秒数がメニューに隠れない ${width}×${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const game = initial();
    // Finish Wave 1-1 in the browser so the reward and tutorial appear together.
    game.money = "56";
    game.units.push(newAlly(game, "slime", 9, 4));
    command(game, { type: "wave", wave: 1 });
    game.enemies.length = 1;
    Object.assign(game.enemies[0], { hp: 1, x: 10, cool: 12 });
    await page.addInitScript(
      (raw) => {
        const save = JSON.parse(raw);
        save.savedAt = Date.now();
        localStorage.setItem("sprout-legion.save", JSON.stringify(save));
      },
      encode(game, 0),
    );
    await page.goto("/");
    await expect(page.locator(".game-guide")).toContainText("住宅を建てよう");
    const counter = page.locator(".wave-countdown");
    await expect(counter).toHaveText(/Wave 1-2 まで [1-3]秒/);
    await expect(page.locator(".first-reward")).toBeInViewport({ ratio: 1 });
    const clearance = await page.evaluate(() => {
      const rect = (selector: string) =>
        document.querySelector(selector)!.getBoundingClientRect();
      return (
        Math.min(innerHeight, rect(".main-menu").top) -
        Math.max(rect(".wave-countdown").bottom, rect(".stop-sortie").bottom)
      );
    });
    expect(clearance).toBeGreaterThanOrEqual(0);
    if (width === 1212) {
      await expect(page.locator(".waveLabel")).toHaveText("Wave 1-2", {
        timeout: 10000,
      });
      await exactButton(page, "出撃停止").click();
      await expect(exactButton(page, "停止予約中")).toBeDisabled();
    } else {
      await exactButton(page, "出撃停止").click();
      await expect(counter).toHaveCount(0);
      await expect(exactButton(page, "出撃開始")).toBeEnabled();
    }
  });
}

for (const boundary of [
  "背景復帰",
  "再読み込み",
  "壁時計のみ進むスリープ相当",
]) {
  test(`PERF-01 停止フレームの残りを ${boundary} で一度だけ処理する`, async ({
    page,
  }) => {
    const game = initial();
    game.advanced = true;
    game.lab.scientist = true;
    game.tutorial = "skip";
    game.awayWave = 0;
    game.stock = 30;
    game.money = "500";
    expect(command(game, { type: "build", kind: "processor", tile: 18 })).toBe(
      "",
    );
    await page.clock.install({ time: new Date("2026-06-01T00:00:00Z") });
    await page.addInitScript(
      (raw) => {
        const send = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (data, ...rest: []) {
          if (typeof data?.now === "number" && data.save)
            sessionStorage.setItem("perf01-resume-at", String(data.now));
          return send.call(this, data, ...rest);
        };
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
    await expect(page.locator("canvas")).toBeVisible();
    const pauseAt = await page.evaluate(() => Date.now() + 500);
    await page.clock.pauseAt(pauseAt);
    await page.clock.fastForward(6000);
    const read = () =>
      page.evaluate(() => localStorage.getItem("sprout-legion.save")!);
    if (boundary === "壁時計のみ進むスリープ相当") {
      const present = await page.evaluate(() => Date.now());
      await page.clock.setSystemTime(present + 15_000);
      await page.clock.runFor(20);
    } else {
      await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
      const checkpoint = decode(await read());
      expect(checkpoint.foregroundMs).toBeGreaterThan(4000);
      await page.clock.fastForward(15_000);
      expect(decode(await read())).toEqual(checkpoint);
      if (boundary === "背景復帰")
        await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
      else await page.reload();
    }
    await expect(
      page.getByRole("button", { name: "離席リザルトを閉じる" }),
    ).toBeVisible();
    const resumed = decode(await read());
    const checkpoint = decode(
      await page.evaluate(() =>
        localStorage.getItem("sprout-legion.save.previous")!,
      ),
    );
    expect(checkpoint.foregroundMs).toBeGreaterThan(4000);
    const resumeAt = await page.evaluate(() =>
      Number(sessionStorage.getItem("perf01-resume-at")),
    );
    // Playwright can round the mocked wall clock at navigation. Use the
    // timestamp actually sent to the worker to compare the full state.
    expect(Math.abs(resumeAt - checkpoint.savedAt - 15_000)).toBeLessThan(100);
    const expected = resume(checkpoint, resumeAt);
    expect(resumed.state).toEqual(expected.save.state);
    expect(resumed.foregroundMs ?? 0).toBeLessThan(100);
    await page.reload();
    await expect(page.locator("canvas")).toBeVisible();
    expect(decode(await read()).state).toEqual(resumed.state);
  });
}
