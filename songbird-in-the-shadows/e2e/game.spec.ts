import { create } from "../src/sim";
import { expect, test } from "@playwright/test";
const url = (port: number) =>
  `http://127.0.0.1:${port}/games/songbird-in-the-shadows/`;
test("production renders WebGL and exposes no controls for tests", async ({
  page,
}) => {
  await page.goto(url(4173));
  await expect(page.locator("canvas")).toBeVisible();
  expect(
    await page
      .locator("canvas")
      .evaluate((canvas: HTMLCanvasElement) =>
        Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl")),
      ),
  ).toBe(true);
  expect(await page.evaluate(() => "songbird" in window)).toBe(false);
  await expect(page.locator("#health")).toHaveText("100 / 100");
  await expect(page.locator("#kills")).not.toHaveText("0", { timeout: 12000 });
});
test("paused Wave matches headless combat and shows both outcomes", async ({
  page,
}) => {
  await page.goto(url(4174));
  await page.waitForFunction(() => !!window.songbird, undefined, {
    timeout: 5000,
  });
  expect(await page.evaluate(() => window.songbird.snapshot().tick)).toBe(0);
  const game = create(6);
  for (const ticks of [97, 999]) {
    for (let i = 0; i < ticks; i++) game.advance(1);
    const actual = await page.evaluate((t) => {
      window.songbird.advance(t);
      return [window.songbird.snapshot(), window.songbird.drainEvents()];
    }, ticks);
    expect(actual).toEqual([game.snapshot(), game.drainEvents()]);
    await expect(page.locator("#health")).toHaveText(
      game.snapshot().health + " / 100",
    );
  }
  await expect(page.getByText("Tower fallen")).toBeVisible();
  await page.getByText("Start new Run").click();
  await page.evaluate(() => window.songbird.advance(999));
  await expect(page.getByText("Wave cleared")).toBeVisible();
  await expect(page.locator("#health")).toHaveText("2 / 100");
});
