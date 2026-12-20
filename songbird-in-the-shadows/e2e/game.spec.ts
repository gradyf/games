import { returning } from "../tests/returning";
import type { Page } from "@playwright/test";
async function returningPlayer(page: Page) {
  await page.addInitScript((meta) => {
    if (!localStorage.getItem("songbird:progress"))
      localStorage.setItem(
        "songbird:progress",
        JSON.stringify({ version: 5, revision: 1, meta }),
      );
  }, returning);
}
import { testSeed } from "../src/app";
import { bossPlan, purchaseInterval } from "../tests/bossPlan";
import { create, type CardId } from "../src/sim";
import { expect, test } from "@playwright/test";
const url = (port: number) =>
  `http://127.0.0.1:${port}/games/songbird-in-the-shadows/`;
test("production renders WebGL and exposes no controls for tests", async ({
  page,
}) => {
  const ink = new Map<string, string | undefined>();
  const failed: string[] = [];
  page.on("response", (r) => {
    const name = /\/assets\/ink\/(\w+)\.svg$/.exec(new URL(r.url()).pathname);
    // Preview answers unknown paths with index.html, so check the type too.
    if (name)
      ink.set(name[1], r.ok() ? r.headers()["content-type"] : "missing");
    if (r.status() >= 400) failed.push(r.url());
  });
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
  // Sprites load from the deployed base path, and nothing 404s.
  const svg = "image/svg+xml";
  expect(Object.fromEntries(ink)).toEqual({
    tower: svg,
    enemy: svg,
    bolt: svg,
  });
  expect(failed).toEqual([]);
});
test("paused Run matches headless combat and shows both outcomes", async ({
  page,
}) => {
  await page.goto(url(4174));
  await page.waitForFunction(() => !!window.songbird, undefined, {
    timeout: 5000,
  });
  expect(await page.evaluate(() => window.songbird.snapshot().tick)).toBe(0);
  const game = create(testSeed);
  const counter = page.locator(".wave");
  await expect(counter).toHaveText("Wave 1 / 20");
  for (const [ticks, label] of [
    [97, "Wave 1 / 20"],
    [450, "Wave 2 / 20"],
    [8500, "Boss Wave 20 / 20"],
    [1000, "Boss Wave 20 / 20"],
  ] as const) {
    for (let i = 0; i < ticks; i++) game.advance(1);
    const actual = await page.evaluate((t) => {
      window.songbird.advance(t);
      return [window.songbird.snapshot(), window.songbird.drainEvents()];
    }, ticks);
    expect(actual).toEqual([game.snapshot(), game.drainEvents()]);
    await expect(counter).toHaveText(label);
    await expect(page.locator("#health")).toHaveText(
      game.snapshot().health + " / 100",
    );
  }
  await expect(page.getByText("Tower fallen")).toBeVisible();
  await page.getByText("Start new Run").click();
  await expect(counter).toHaveText("Wave 1 / 20");
  await expect(page.locator("#health")).toHaveText("100 / 100");
  await page.evaluate(() => window.songbird.advance(10000));
  await expect(page.getByText("Run won")).toBeVisible();
  await expect(page.locator("#health")).toHaveText("5 / 100");
});

test("speed respects initial unlocks and missed frames earn time only once", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await returningPlayer(page);
  await page.goto(url(4174));
  await page.waitForFunction(() => !!window.songbird);
  await page.clock.pauseAt(new Date("2026-01-01T00:00:10Z"));
  const speed = page.getByRole("button", { name: "Change speed" });
  await speed.dispatchEvent("click");
  await speed.dispatchEvent("click");
  await expect(speed).toHaveText("1×", { timeout: 1000 });
  await speed.dispatchEvent("click");
  await page.getByRole("button", { name: "Resume" }).dispatchEvent("click");
  await page.clock.fastForward(3000);
  await page.clock.runFor(80);
  await page.getByRole("button", { name: "Pause" }).dispatchEvent("click");
  await page.clock.runFor(96);
  const expected = create(testSeed, returning);
  // At 2×, 3080 ms earns 123 ticks and leaves 10 ms toward the next.
  expected.advance(123);
  expect(await page.evaluate(() => window.songbird.snapshot())).toEqual(
    expected.snapshot(),
  );
  await page.getByRole("button", { name: "Resume" }).dispatchEvent("click");
  await page.clock.fastForward(2000);
  await page.getByRole("button", { name: "Pause" }).dispatchEvent("click");
  await page.clock.runFor(96);
  expected.advance(80);
  expect(await page.evaluate(() => window.songbird.snapshot())).toEqual(
    expected.snapshot(),
  );
  await page.reload();
  // The hook appears only after saved progress loads.
  await page.waitForFunction(() => !!window.songbird);
  await page.clock.runFor(64);
  expect(await page.evaluate(() => window.songbird.snapshot().tick)).toBe(0);
});

test("spend Gold mid-Wave and start the next Run with a fresh Shop", async ({
  page,
}) => {
  await returningPlayer(page);
  await page.goto(url(4174));
  await page.waitForFunction(() => !!window.songbird);
  const shop = page.getByRole("complementary", { name: "Shop" });
  const health = shop.getByRole("button", { name: /Max health/ });
  await expect(shop.getByRole("button")).toHaveCount(8);
  await expect(health).toBeDisabled();
  await page.evaluate(() => window.songbird.advance(100));
  await expect(page.locator("#gold")).toHaveText("3");
  await health.click();
  await page.evaluate(() => window.songbird.advance(1));
  await expect(page.locator("#health")).toHaveText("110 / 110");
  await expect(page.locator("#gold")).toHaveText("0");
  await expect(health).toContainText("6 Gold");
  await page.evaluate(() => window.songbird.advance(20000));
  await page.getByText("Start new Run").click();
  await expect(page.locator("#gold")).toHaveText("0");
  await expect(health).toContainText("3 Gold");
  await expect(page.locator("#health")).toHaveText("100 / 100");
});

test("buy Potions at rising prices and use one to heal the Tower", async ({
  page,
}) => {
  await returningPlayer(page);
  await page.goto(url(4174));
  await page.waitForFunction(() => !!window.songbird);
  const expected = create(testSeed, returning);
  const step = async (ticks: number) => {
    expected.advance(ticks);
    const actual = await page.evaluate((t) => {
      window.songbird.advance(t);
      return [window.songbird.snapshot(), window.songbird.drainEvents()];
    }, ticks);
    expect(actual).toEqual([expected.snapshot(), expected.drainEvents()]);
  };
  const potions = page.getByRole("group", { name: "Potions" });
  const buy = potions.getByRole("button", { name: /^Potion/ });
  const use = potions.getByRole("button", { name: /Use Potion/ });
  await expect(buy).toContainText("5 Gold");
  await expect(use).toContainText("0 held");
  await expect(use).toBeDisabled();
  await step(300);
  await expect(page.locator("#health")).toHaveText("96 / 100");
  await buy.click();
  expected.submit({ type: "buyPotion" });
  await step(1);
  await expect(buy).toContainText("10 Gold");
  await expect(use).toContainText("1 held");
  await use.click();
  expected.submit({ type: "usePotion" });
  await step(1);
  await expect(page.locator("#health")).toHaveText("100 / 100");
  await expect(use).toContainText("0 held");
  await expect(use).toBeDisabled();
});

test("a purchase cannot affect ticks due before the click", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await returningPlayer(page);
  await page.goto(url(4174));
  await page.waitForFunction(() => !!window.songbird);
  await page.clock.pauseAt(new Date("2026-01-01T00:00:10Z"));
  await page.evaluate(() => window.songbird.advance(100));
  await page.clock.runFor(64);
  await page.getByRole("button", { name: "Resume" }).dispatchEvent("click");
  const damage = page.getByRole("button", { name: /Damage/ });
  await damage.evaluate((button) =>
    setTimeout(() => (button as HTMLButtonElement).click(), 1),
  );
  await page.clock.fastForward(1500);
  await page.clock.runFor(96);
  const purchases = await page.evaluate(() =>
    window.songbird.drainEvents().filter((e) => e.type === "purchase"),
  );
  expect(purchases).toMatchObject([{ tick: 131 }]);
});

test("bank Essence, buy a permanent upgrade and retain it across reloads", async ({
  page,
}) => {
  await page.goto(url(4174));
  await page.waitForFunction(() => !!window.songbird);
  await page.evaluate(() => window.songbird.advance(20000));
  await expect(page.locator("#earned")).toHaveText("19 Essence earned");
  const health = page.getByRole("button", { name: /Permanent max health/ });
  await health.click();
  await expect(health).toContainText("20 Essence");
  await expect(health).toBeDisabled();
  await page.getByText("Start new Run").click();
  await expect(page.locator("#health")).toHaveText("102 / 102");
  await page.reload();
  await expect(page.locator("#essence")).toHaveText("9");
  await expect(page.locator("#health")).toHaveText("102 / 102");
});

test("export local Run history with ordered combat, controls and outcomes", async ({
  page,
}) => {
  await returningPlayer(page);
  await page.goto(url(4174));
  await page.waitForFunction(() => !!window.songbird);
  await page.getByRole("button", { name: "Change speed" }).click();
  await page.evaluate(() => window.songbird.advance(20000));
  await page.getByText("Start new Run").click();
  await page.evaluate(() => window.songbird.advance(20000));
  await expect(page.locator("#earned")).toHaveText("30 Essence earned");
  await page.reload();
  await page.getByLabel("Run Tier").fill("1");
  await page.getByText("Start new Run").click();
  await page.waitForFunction(() => !!window.songbird);
  await page.evaluate(() => {
    localStorage.removeItem("songbird:progress");
    window.songbird.advance(500);
  });
  await expect(page.locator("#warning")).toContainText("Reload");
  const download = page.waitForEvent("download");
  await page.getByText("Export Run logs").click();
  const { readFile } = await import("node:fs/promises");
  const { runs } = JSON.parse(
    await readFile(await (await download).path(), "utf8"),
  );
  expect(runs).toHaveLength(3);
  expect(runs[2].waves[0]).toMatchObject({
    saved: false,
    saveWarning: expect.stringContaining("Reload"),
  });
  expect(runs[0]).toMatchObject({
    seed: testSeed,
    summary: { phase: "lost", earned: 19 },
  });
  expect(runs[0].events[0]).toMatchObject({ type: "speed", speed: 2 });
  expect(runs[0].events.at(-1).type).toBe("restart");
  expect(runs[1].summary).toMatchObject({ phase: "won", earned: 30 });
  expect(runs[1].waves).toHaveLength(20);
  expect(runs[1].waves.at(-1)).toMatchObject({
    wave: 20,
    health: 5,
    reward: 11,
    saved: true,
  });
  expect(runs[1].events).toContainEqual(
    expect.objectContaining({ type: "won" }),
  );
});

test("only one open tab can bank rewards", async ({ page, context }) => {
  await page.goto(url(4174));
  await page.waitForFunction(() => !!window.songbird);
  const second = await context.newPage();
  await second.goto(url(4174));
  await second.waitForFunction(() => !!window.songbird);
  await expect(second.locator("#warning")).toContainText("another tab");
  await Promise.all([
    page.evaluate(() => window.songbird.advance(500)),
    second.evaluate(() => window.songbird.advance(20000)),
  ]);
  await second.close();
  await page.reload();
  await expect(page.locator("#essence")).toHaveText("1");
});

test("win, choose Tier 2 and return to Tier 1 after reloading", async ({
  page,
}) => {
  await page.goto(url(4174));
  await page.waitForFunction(() => !!window.songbird);
  const finish = () => page.evaluate(() => window.songbird.advance(20000));
  const start = page.getByRole("button", { name: "Start new Run" });
  await finish();
  await start.click();
  await finish();
  await expect(page.getByText("Run won")).toBeVisible();
  const tier = page.getByLabel("Run Tier");
  await expect(page.locator("#card-shop")).toBeVisible();
  await tier.fill("2");
  await start.click();
  await expect(page.locator("#current-tier")).toHaveText("Tier 2");
  await page.evaluate(() => window.songbird.advance(1));
  expect(
    await page.evaluate(() =>
      window.songbird.snapshot().enemies.some((e) => e.dart),
    ),
  ).toBe(true);
  await page.reload();
  await expect(tier).toHaveAttribute("max", "2");
  const download = page.waitForEvent("download");
  await page.getByText("Export Run logs").click();
  await download;
  await tier.fill("1");
  await start.click();
  await expect(page.locator("#current-tier")).toHaveText("Tier 1");
  expect(await page.evaluate(() => window.songbird.snapshot().tier)).toBe(1);
});
test("Targeting Priority steers the Tower and resets with the next Run", async ({
  page,
}) => {
  await returningPlayer(page);
  await page.goto(url(4174));
  await page.waitForFunction(() => !!window.songbird);
  const targeting = page.getByRole("group", { name: "Targeting Priority" });
  const strongest = targeting.getByRole("radio", { name: "Strongest" });
  await expect(targeting.getByRole("radio", { name: "Nearest" })).toBeChecked();
  await targeting.locator("label", { hasText: "Strongest" }).click();
  await expect(strongest).toBeChecked();
  const expected = create(testSeed, returning);
  expected.submit({ type: "target", priority: "strongest" });
  expected.advance(400);
  const nearest = create(testSeed, returning);
  nearest.advance(400);
  const actual = await page.evaluate(() => {
    window.songbird.advance(400);
    return [window.songbird.snapshot(), window.songbird.drainEvents()];
  });
  expect(actual).toEqual([expected.snapshot(), expected.drainEvents()]);
  const shots = (events: { type: string }[]) =>
    events.filter((e) => e.type === "shot");
  // The setting really changed which Enemies were hit.
  expect(shots(actual[1] as { type: string }[])).not.toEqual(
    shots(nearest.drainEvents()),
  );
  await page.evaluate(() => window.songbird.advance(20000));
  await expect(strongest).toBeDisabled();
  await page.getByText("Start new Run").click();
  await expect(targeting.getByRole("radio", { name: "Nearest" })).toBeChecked();
  await expect(strongest).toBeEnabled();
});

test("buy a Card after a Run and keep it in the Collection across reloads", async ({
  page,
}) => {
  await page.goto(url(4174));
  await page.waitForFunction(() => !!window.songbird);
  await page.evaluate(() => window.songbird.advance(20000));
  const shop = page.getByRole("group", { name: "Buy Cards" });
  const piercing = shop.getByRole("button", { name: /Piercing shots/ });
  await expect(piercing).toContainText("15 Essence");
  await piercing.click();
  await expect(piercing).toContainText("Owned");
  await expect(piercing).toBeDisabled();
  await expect(page.locator("#essence")).toHaveText("4");
  await page.reload();
  await page.waitForFunction(() => !!window.songbird);
  expect(
    await page.evaluate(() => window.songbird.snapshot().meta.collection),
  ).toEqual(["piercing"]);
});

test("a Draft stops the Run at Wave 5 and the picked Card lasts the Run", async ({
  page,
}) => {
  const meta = {
    ...returning,
    collection: ["damageBoost", "speedBoost", "rangeBoost"] as CardId[],
  };
  await page.goto(url(4174));
  await page.evaluate(
    (meta) =>
      localStorage.setItem(
        "songbird:progress",
        JSON.stringify({ version: 5, revision: 1, meta }),
      ),
    meta,
  );
  await page.reload();
  await page.waitForFunction(() => !!window.songbird);
  const expected = create(testSeed, meta);
  expected.advance(20000);
  const draft = page.getByRole("group", { name: "Draft" });
  const actual = await page.evaluate(() => {
    window.songbird.advance(20000);
    return [window.songbird.snapshot(), window.songbird.drainEvents()];
  });
  expect(actual).toEqual([expected.snapshot(), expected.drainEvents()]);
  await expect(page.getByText("Keep one Card")).toBeVisible();
  await expect(draft.getByRole("button")).toHaveCount(3);
  await expect(page.getByRole("button", { name: /Damage/ })).toBeDisabled();
  await draft.getByRole("button", { name: /Sharpened bolts/ }).click();
  await expect(page.getByText("Keep one Card")).toBeHidden();
  await expect(page.locator("#run-cards")).toHaveText("Cards: Sharpened bolts");
  expected.submit({ type: "pick", card: "damageBoost" });
  expected.advance(300);
  const after = await page.evaluate(() => {
    window.songbird.advance(300);
    return [window.songbird.snapshot(), window.songbird.drainEvents()];
  });
  expect(after).toEqual([expected.snapshot(), expected.drainEvents()]);
  await expect(page.getByRole("button", { name: /Damage/ })).toContainText(
    "4 → 5",
  );
});

test("a Draft stops catch-up and picking does not release the backlog", async ({
  page,
}) => {
  const meta = {
    ...returning,
    collection: ["damageBoost", "speedBoost", "rangeBoost"] as CardId[],
  };
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await page.goto(url(4174));
  await page.evaluate(
    (meta) =>
      localStorage.setItem(
        "songbird:progress",
        JSON.stringify({ version: 5, revision: 1, meta }),
      ),
    meta,
  );
  await page.reload();
  await page.waitForFunction(() => !!window.songbird);
  await page.clock.pauseAt(new Date("2026-01-01T00:00:10Z"));
  const expected = create(testSeed, meta);
  const draftTick = expected.advance(20000).ticks;
  await page.getByRole("button", { name: "Resume" }).dispatchEvent("click");
  // Owe twice the ticks needed to reach the Draft, as if the tab had been hidden.
  await page.clock.fastForward(draftTick * 2 * 50);
  await page.clock.runFor(2000);
  await expect(page.getByText("Keep one Card")).toBeVisible();
  expect(await page.evaluate(() => window.songbird.snapshot())).toMatchObject({
    phase: "draft",
    tick: draftTick,
  });
  await expect(page.locator("#catchup")).toBeHidden();
  await page
    .getByRole("group", { name: "Draft" })
    .getByRole("button", { name: /Quick string/ })
    .click();
  await page.clock.runFor(96);
  const tick = await page.evaluate(() => window.songbird.snapshot().tick);
  expect(tick - draftTick).toBeLessThanOrEqual(3);
});

test("buy faster speeds between Runs and cycle through saved speeds after reload", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto(url(4174));
  const ready = () => page.waitForFunction(() => !!window.songbird);
  await ready();
  const finish = () => page.evaluate(() => window.songbird.advance(20000));
  const start = page.getByRole("button", { name: "Start new Run" });
  const speed = page.getByRole("button", { name: "Change speed" });
  await finish();
  await page
    .getByRole("button", { name: "Unlock 3× game speed · 10 Essence" })
    .click();
  const four = page.getByRole("button", {
    name: "Unlock 4× game speed · 20 Essence",
  });
  await expect(four).toBeDisabled();
  await start.click();
  await speed.click();
  await speed.click();
  await expect(speed).toHaveText("3×");
  await finish();
  await four.click();
  await expect(page.locator("#essence")).toHaveText("19");
  await page.reload();
  await start.click();
  await ready();
  await page.clock.pauseAt(
    new Date(await page.evaluate(() => Date.now() + 1000)),
  );
  const expected = create(
    testSeed,
    {
      clears: 39,
      directives: [],
      highestTier: 2,
      essence: 19,
      maxHealth: 0,
      range: 0,
      maxSpeed: 4,
      collection: [],
    },
    2,
  );
  for (const value of [2, 3, 4, 1]) {
    await speed.dispatchEvent("click");
    await expect(speed).toHaveText(value + "×");
    await page.getByRole("button", { name: "Resume" }).dispatchEvent("click");
    await page.clock.fastForward(1000);
    await page.getByRole("button", { name: "Pause" }).dispatchEvent("click");
    await page.clock.runFor(48);
    expected.advance(20 * value);
    expect(await page.evaluate(() => window.songbird.drainEvents())).toEqual(
      expected.drainEvents(),
    );
    expect(await page.evaluate(() => window.songbird.snapshot())).toEqual(
      expected.snapshot(),
    );
  }
});

test("pick an Ability, cast it by click, watch its cooldown, then let it fire on its own", async ({
  page,
}) => {
  const meta = {
    ...returning,
    collection: ["bomb"] as CardId[],
  };
  await page.goto(url(4174));
  await page.evaluate(
    (meta) =>
      localStorage.setItem(
        "songbird:progress",
        JSON.stringify({ version: 5, revision: 1, meta }),
      ),
    meta,
  );
  await page.reload();
  await page.waitForFunction(() => !!window.songbird);
  const expected = create(testSeed, meta);
  const step = async (ticks: number) => {
    expected.advance(ticks);
    const actual = await page.evaluate((t) => {
      window.songbird.advance(t);
      return [window.songbird.snapshot(), window.songbird.drainEvents()];
    }, ticks);
    expect(actual).toEqual([expected.snapshot(), expected.drainEvents()]);
    return actual[1] as { type: string; auto?: boolean }[];
  };
  await step(20000);
  const abilities = page.getByRole("group", { name: "Abilities" });
  await expect(abilities).toBeHidden();
  await page
    .getByRole("group", { name: "Draft" })
    .getByRole("button", { name: /Bomb/ })
    .click();
  expected.submit({ type: "pick", card: "bomb" });
  await step(100);
  const bomb = abilities.getByRole("button", { name: /Bomb/ });
  await expect(bomb).toContainText("Ready");
  await bomb.click();
  expected.submit({ type: "cast", card: "bomb" });
  await step(1);
  await expect(bomb).toContainText("20 s");
  await expect(bomb).toBeDisabled();
  await step(380);
  await expect(bomb).toContainText("1 s");
  await abilities
    .getByRole("checkbox", { name: "Bomb fires on its own" })
    .check();
  expected.submit({ type: "autoCast", card: "bomb", on: true });
  // Ready again after 19 more ticks, then every 400 ticks: 3 casts in 820.
  const events = await step(820);
  expect(events.filter((e) => e.type === "cast")).toEqual(
    Array(3).fill(expect.objectContaining({ auto: true })),
  );
  await expect(
    abilities.getByRole("checkbox", { name: "Bomb fires on its own" }),
  ).toBeChecked();
});

test("pick a Consumable in a Draft and use it like a Potion", async ({
  page,
}) => {
  const meta = {
    ...returning,
    collection: ["firepot"] as CardId[],
  };
  await page.goto(url(4174));
  await page.evaluate(
    (meta) =>
      localStorage.setItem(
        "songbird:progress",
        JSON.stringify({ version: 5, revision: 1, meta }),
      ),
    meta,
  );
  await page.reload();
  await page.waitForFunction(() => !!window.songbird);
  const expected = create(testSeed, meta);
  const step = async (ticks: number) => {
    expected.advance(ticks);
    const actual = await page.evaluate((t) => {
      window.songbird.advance(t);
      return [window.songbird.snapshot(), window.songbird.drainEvents()];
    }, ticks);
    expect(actual).toEqual([expected.snapshot(), expected.drainEvents()]);
    return actual[1] as { type: string }[];
  };
  await step(20000);
  const consumables = page.getByRole("group", { name: "Consumables" });
  await expect(consumables).toBeHidden();
  await page
    .getByRole("group", { name: "Draft" })
    .getByRole("button", { name: /Firepot/ })
    .click();
  expected.submit({ type: "pick", card: "firepot" });
  await step(200);
  const use = consumables.getByRole("button", { name: /Use Firepot/ });
  await expect(use).toContainText("1 held");
  await use.click();
  expected.submit({ type: "useConsumable", card: "firepot" });
  const events = await step(1);
  expect(events[0]).toMatchObject({ type: "consumableUsed" });
  expect(events.some((e) => e.type === "blast")).toBe(true);
  await expect(use).toContainText("0 held");
  await expect(use).toBeDisabled();
});

for (const speed of [1, 4]) {
  test(`the Boss survives the first 12 game seconds at ${speed}×`, async ({
    page,
  }) => {
    await page.clock.install();
    await page.goto(url(4174));
    const meta = {
      ...returning,
      maxSpeed: 4,
    };
    await page.evaluate(
      (meta) =>
        localStorage.setItem(
          "songbird:progress",
          JSON.stringify({ version: 5, revision: 1, meta }),
        ),
      meta,
    );
    await page.reload();
    await page.waitForFunction(() => !!window.songbird);
    const game = create(testSeed, meta);
    const shop = page.getByRole("complementary", { name: "Shop" });
    for (const [stat, label] of bossPlan) {
      game.advance(purchaseInterval);
      game.submit({ type: "buy", stat });
      await page.evaluate((n) => window.songbird.advance(n), purchaseInterval);
      await shop.getByRole("button", { name: new RegExp(label) }).click();
    }
    const start = game.snapshot().tick;
    game.advance(20000);
    const boss = game.drainEvents().find((e) => e.type === "spawn" && e.boss)!;
    await page.evaluate((n) => window.songbird.advance(n), boss.tick - start);
    await expect(page.locator(".wave")).toHaveText("Boss Wave 20 / 20");
    await expect(page.locator("#boss progress")).toBeVisible();
    await page.clock.pauseAt(
      new Date(await page.evaluate(() => Date.now() + 1000)),
    );
    for (let i = 1; i < speed; i++)
      await page.locator("#speed").dispatchEvent("click");
    await page.getByRole("button", { name: "Resume" }).dispatchEvent("click");
    await page.clock.fastForward(12000 / speed);
    await page.clock.runFor(96);
    const state = await page.evaluate(() => window.songbird.snapshot());
    expect(state.tick).toBeGreaterThanOrEqual(boss.tick + 240);
    expect(state.enemies.some((e) => e.boss)).toBe(true);
    await page.evaluate(() => window.songbird.advance(20000));
    await page.clock.runFor(64);
    await expect(page.getByText("Run won")).toBeVisible();
  });
}

test("Tier selection previews rewards and a Boss bonus spends surplus Gold", async ({
  page,
}) => {
  await page.goto(url(4174));
  await page.evaluate(
    (returning) =>
      localStorage.setItem(
        "songbird:progress",
        JSON.stringify({
          version: 5,
          revision: 1,
          meta: {
            ...returning,
            highestTier: 6,
            range: 1,
            maxHealth: 1,
            essence: 23,
            maxSpeed: 4,
          },
        }),
      ),
    returning,
  );
  await page.reload();
  const tier = page.getByLabel("Run Tier");
  await expect(page.locator("#card-shop")).toBeHidden();
  await expect(page.locator("#payout")).toContainText("35 Essence");
  await tier.fill("1");
  await expect(page.locator("#payout")).toContainText("30 Essence");
  await page.getByText("Start new Run").click();
  await page.waitForFunction(() => !!window.songbird);
  const bonus = page.getByRole("button", { name: /Boss bonus/ });
  await expect(bonus).toBeDisabled();
  await page.evaluate(() => window.songbird.advance(3000));
  await expect(bonus).toContainText("60 Gold");
  await bonus.click();
  await page.evaluate(() => window.songbird.advance(1));
  await expect(bonus).toContainText("120 Gold");
  expect(
    await page.evaluate(
      () => window.songbird.snapshot().shop!.bossDamage.value,
    ),
  ).toBe(3);
  await page.evaluate(() => window.songbird.advance(20000));
  await expect(page.getByText(/fire earlier/)).toBeVisible();
});

test("first clears reveal the Shop and speed once, even across reloads", async ({
  page,
}) => {
  await page.goto(url(4174));
  await page.waitForFunction(() => !!window.songbird);
  for (const selector of [
    "aside",
    "#speed",
    "#current-tier",
    "#essence",
    "#targeting",
    "#potions",
  ])
    await expect(page.locator(selector)).toBeHidden();
  await page.evaluate(() => window.songbird.advance(500));
  await expect(page.locator("aside")).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Shop");
  await expect(page.locator("#speed")).toBeHidden();
  await page.reload();
  await page.waitForFunction(() => !!window.songbird);
  await expect(page.locator("aside")).toBeVisible();
  await expect(page.getByRole("status")).toBeHidden();
  await page.evaluate(() => window.songbird.advance(500));
  await expect(page.locator("#speed")).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Game speed");
});

test("a first defeat reveals Cards and keeps their effects available on reload", async ({
  page,
}) => {
  await page.goto(url(4174));
  const ready = () => page.waitForFunction(() => !!window.songbird);
  await ready();
  await page.evaluate(() => window.songbird.advance(20000));
  await expect(page.getByLabel("Run Tier")).toBeHidden();
  const store = page.getByRole("group", { name: "Buy Cards" });
  await expect(store.getByRole("button", { name: /Bomb/ })).toBeVisible();
  await store.getByRole("button", { name: /Firepot/ }).click();
  await page.reload();
  await ready();
  await expect(page.locator("#targeting")).toBeVisible();
  await expect(page.locator("#potions")).toBeVisible();
  await expect(page.getByRole("status")).toBeHidden();
  await page.evaluate(() => window.songbird.advance(20000));
  await page
    .getByRole("group", { name: "Draft" })
    .getByRole("button", { name: /Firepot/ })
    .click();
  await expect(page.getByRole("button", { name: /Use Firepot/ })).toContainText(
    "1 held",
  );
});

test("after a first win, Enemies adapt to a Damage build and show their Traits", async ({
  page,
}) => {
  const meta = { ...returning, highestTier: 2 };
  await page.goto(url(4174));
  await page.evaluate(
    (meta) =>
      localStorage.setItem(
        "songbird:progress",
        JSON.stringify({ version: 5, revision: 1, meta }),
      ),
    meta,
  );
  await page.reload();
  await page.getByLabel("Run Tier").fill("1");
  await page.getByRole("button", { name: "Start new Run" }).click();
  await page.waitForFunction(() => !!window.songbird);
  const expected = create(testSeed, meta, 1);
  const traits = page.getByRole("group", { name: "Enemy Traits" });
  const damage = page
    .getByRole("complementary", { name: "Shop" })
    .getByRole("button", { name: /Damage/ });
  await expect(traits).toBeHidden();
  while (expected.snapshot().wave < 5) {
    if (await damage.isEnabled()) {
      await damage.click();
      expected.submit({ type: "buy", stat: "damage" });
    }
    // Large steps keep browser round trips few on slower CI runners.
    expected.advance(100);
    await page.evaluate(() => window.songbird.advance(100));
  }
  expect(
    await page.evaluate(() => [
      window.songbird.snapshot(),
      window.songbird.drainEvents(),
    ]),
  ).toEqual([expected.snapshot(), expected.drainEvents()]);
  await expect(traits).toBeVisible();
  await expect(traits.getByRole("listitem")).toHaveText([
    "Armoured 1 Shots deal 10% less per level.",
  ]);
  await expect(traits).toContainText(
    "Wave 4: Enemies grew Armoured 1 against your Damage buys (100% of Gold spent).",
  );
  // Step until the next group of Enemies is on the field.
  const enemies = await page.evaluate(() => {
    for (let i = 0; i < 50; i++) {
      const { enemies } = window.songbird.snapshot();
      if (enemies.length) return enemies;
      window.songbird.advance(10);
    }
    return [];
  });
  expect(enemies.length).toBeGreaterThan(0);
  for (const enemy of enemies) expect(enemy.traits).toEqual({ armoured: 1 });
});

test("Directives reveal, save, reorder and explain their actions across reloads", async ({
  page,
}) => {
  test.setTimeout(90000);
  await returningPlayer(page);
  await page.goto(url(4174));
  await page.waitForFunction(() => !!window.songbird);
  const open = page.getByRole("button", { name: "Directives", exact: true });
  await expect(open).toBeHidden();
  await page.evaluate(() => window.songbird.advance(1100));
  await expect(open).toBeVisible();
  await open.click();
  const editor = page.getByRole("dialog");
  const add = editor.getByRole("button", { name: "Add Directive" });
  const save = editor.getByRole("button", { name: "Save Directives" });
  await add.click();
  const rows = editor.getByRole("group");
  await rows.first().getByLabel("Condition").selectOption("wave");
  await rows.first().getByLabel("Action").selectOption("target:strongest");
  await add.click();
  await rows.last().getByLabel("Condition").selectOption("wave");
  await rows.last().getByLabel("Action").selectOption("target:fastest");
  await rows.last().getByRole("button", { name: "Move up" }).click();
  await save.click();
  await page.reload();
  await page.waitForFunction(() => !!window.songbird);
  await page.evaluate(() => window.songbird.advance(1));
  await expect(page.locator("#fired")).toContainText("Directive 1");
  await expect(page.locator("#fired")).toContainText("Fastest");
  await open.click();
  await rows.first().getByLabel("Enabled").uncheck();
  await save.click();
  await page.evaluate(() => window.songbird.advance(1));
  expect(await page.evaluate(() => window.songbird.snapshot().targeting)).toBe(
    "strongest",
  );
  await open.click();
  await rows.first().getByRole("button", { name: "Delete" }).click();
  await rows.first().getByLabel("Action").selectOption("target:nearest");
  await save.click();
  await page.evaluate(() => window.songbird.advance(1));
  expect(await page.evaluate(() => window.songbird.snapshot().targeting)).toBe(
    "nearest",
  );
  expect(
    await page.evaluate(() => window.songbird.snapshot().meta.directives),
  ).toHaveLength(1);
});
