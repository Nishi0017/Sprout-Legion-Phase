import { test, expect } from "@playwright/test";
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
      const y = box.y + 112 * zoom;
      const tap = () =>
        mobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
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
      await expect(gold).toHaveText("74 G", { timeout: 22000 });
      await expect(page.locator("footer")).toContainText("勝利");
      await button("農場").click();
      await button("種まき").click();
      await tap();
      await expect(gold).toHaveText("73 G");
      await button("Wave 1").click();
      await expect(page.locator("footer")).toContainText("戦闘中");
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
test("無人で敗北したら資金を維持し再挑戦", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Wave 1", exact: true }).click();
  await expect(page.locator("footer")).toContainText("敗北", {
    timeout: 35000,
  });
  await expect(page.locator("strong")).toHaveText("50 G");
  await page.getByRole("button", { name: "Wave 1", exact: true }).click();
  await expect(page.locator("footer")).toContainText("門 12/12");
});

test("手動で雇用費を稼ぎ、3職種による栽培・出撃と研究を確認", async ({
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
  await button("自動周回 OFF").click();
  await tend("収穫");
  await expect(page.locator("header")).toContainText("軍団 4/12");
  const funds = async () =>
    Number((await page.locator("strong").innerText()).split(" ")[0]);
  await expect.poll(funds, { timeout: 100000 }).toBeGreaterThanOrEqual(135);
  await button("雇用 0/3").click();
  for (const job of ["種まき係", "水やり係", "収穫係"])
    await button(job + "を雇用").click();
  await expect(page.getByRole("dialog")).toContainText("満員");
  await button("閉じる").click();
  await expect(page.locator("footer")).toContainText(/移動 [1-9]/, {
    timeout: 25000,
  });
  await page.screenshot({ path: test.info().outputPath("staff.png") });
  await expect.poll(funds, { timeout: 60000 }).toBeGreaterThanOrEqual(65);
  await button("栽培設定").click();
  await button("マッシュを研究").click();
  await button("畑 1 スライム").click();
  await button("畑 2 スライム").click();
  await expect(button("畑 1 マッシュ")).toBeVisible();
  await expect(button("畑 3 スライム")).toBeVisible();
  await button("閉じる").click();
  await button("雇用 3/3").click();
  await button("収穫係を解雇").click();
  await button("閉じる").click();
  await expect(button("雇用 2/3")).toBeVisible();
});
test("スマホで雇用・資金不足・解雇", async ({ browser }) => {
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  await page.goto("/");
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).tap();
  await tap("雇用 0/3");
  await tap("種まき係を雇用");
  await tap("水やり係を雇用");
  await expect(page.getByRole("alert")).toContainText("資金");
  await tap("種まき係を解雇");
  await tap("閉じる");
  await expect(page.locator("strong")).toHaveText("10 G");
  await tap("栽培設定");
  await tap("ソーンを研究");
  await expect(page.getByRole("alert")).toContainText("研究資金");
  await page.close();
});

test("スマホの経営画面で道路の建設・移動・強化・撤去、取り置きと売却", async ({
  browser,
}) => {
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  await page.goto("/");
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).tap();
  await tap("経営");
  await tap("道路 10 G");
  await tap("移動");
  await tap("マス 2");
  await tap("ここに移動");
  await tap("強化 10 G");
  await expect(page.getByRole("dialog")).toContainText("道路 Lv.2");
  await tap("撤去");
  await tap("マス 28");
  await page.getByRole("dialog").getByRole("button", { name: "＋" }).tap();
  await tap("閉じる");
  const box = (await page.locator("canvas").boundingBox())!;
  const plot = () =>
    page.touchscreen.tap(
      box.x + box.width / 2 - box.height / 16,
      box.y + (112 * box.height) / 256,
    );
  await plot();
  await tap("水やり");
  await plot();
  await expect(page.getByRole("status")).toContainText("「収穫」", {
    timeout: 9000,
  });
  await tap("収穫");
  await plot();
  await expect(page.locator("header")).toContainText("軍団 0/12");
  await tap("経営");
  await tap("マス 28");
  await expect(page.getByRole("dialog")).toContainText("1 / 1");
  await page.getByRole("dialog").getByRole("button", { name: "−" }).tap();
  await tap("在庫");
  await expect(page.locator("strong")).toHaveText("54 G", { timeout: 20000 });
  await expect(page.getByRole("dialog")).toContainText("倉庫 3/30", {
    timeout: 10000,
  });
  await tap("戦場・倉庫から売却 ＋6 G");
  await expect(page.locator("strong")).toHaveText("60 G");
  await page.screenshot({ path: test.info().outputPath("inventory.png") });
  await page.close();
});
