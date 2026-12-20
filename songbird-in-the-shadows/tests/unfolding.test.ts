import { test, expect } from "vitest";
import { create, restore } from "../src/sim";

test("the first Wave banks Gold but hides the Shop and rejects early commands", () => {
  const game = create(6);
  game.advance(250);
  const start = game.snapshot();
  for (const key of [
    "tier",
    "shop",
    "gold",
    "targeting",
    "potions",
    "draft",
    "deck",
    "cards",
    "abilities",
  ])
    expect(start).not.toHaveProperty(key);
  expect(start.meta).not.toHaveProperty("maxSpeed");
  game.drainEvents();
  game.submit({ type: "buy", stat: "damage" });
  game.submit({ type: "target", priority: "fastest" });
  game.submit({ type: "buyPotion" });
  game.advance(1);
  expect(game.drainEvents().filter((e) => e.type === "rejected")).toHaveLength(
    3,
  );
  game.advance(249);
  expect(game.snapshot()).toMatchObject({
    shop: { damage: { value: 1 } },
    gold: game.snapshot().kills,
  });
  expect(game.drainEvents().filter((e) => e.type === "revealed")).toMatchObject(
    [{ system: "shop" }],
  );
  const resumed = restore(game.serialise());
  resumed.submit({ type: "buy", stat: "damage" });
  resumed.advance(1);
  expect(resumed.snapshot().shop?.damage.value).toBe(2);
});

test("a loss, spending Essence and a win reveal each system exactly once", () => {
  const game = create(6);
  const reveals = () =>
    game
      .drainEvents()
      .filter((e) => e.type === "revealed")
      .map((e) => e.system);
  game.advance(20000);
  expect(game.snapshot()).toMatchObject({
    phase: "lost",
    meta: { clears: 19, essence: 19 },
  });
  expect(reveals()).toEqual([
    "shop",
    "speed",
    "targeting",
    "potions",
    "upgrades",
    "cards",
    "abilities",
    "consumables",
  ]);
  game.submit({ type: "upgrade", stat: "maxHealth" });
  game.submit({ type: "buyCard", card: "damageBoost" });
  game.submit({ type: "restart" });
  expect(game.snapshot()).toMatchObject({
    health: 102,
    meta: { essence: 1 },
    targeting: "nearest",
    potions: { held: 0 },
  });
  game.advance(20000);
  expect(game.snapshot().draft).toEqual(["damageBoost"]);
  while (game.snapshot().phase === "draft") {
    game.submit({ type: "pick", card: "damageBoost" });
    game.advance(20000);
  }
  expect(game.snapshot().phase).toBe("won");
  expect(reveals()).toEqual(["tiers"]);
  game.submit({ type: "restart", tier: 2 });
  expect(game.snapshot().tier).toBe(2);
});

test("only revealed Card kinds can be bought even with enough Essence", () => {
  const game = create(1);
  game.advance(20000);
  const save = game.serialise();
  save.state.meta.clears = 15;
  const early = restore(save);
  early.drainEvents();
  early.submit({ type: "buyCard", card: "bomb" });
  early.submit({ type: "buyCard", card: "piercing" });
  expect(early.drainEvents().map((e) => e.type)).toEqual([
    "rejected",
    "purchase",
  ]);
  expect(early.snapshot().meta.collection).toEqual(["piercing"]);
});

test("permanent upgrade offers are absent until the tenth clear", () => {
  const game = create(1);
  game.advance(500);
  expect(game.snapshot().meta).not.toHaveProperty("range");
  expect(game.snapshot().meta).not.toHaveProperty("maxHealth");
  game.advance(5000);
  expect(game.snapshot().meta).toMatchObject({ range: 0, maxHealth: 0 });
});

test("short losses still fund a permanent upgrade without Shop purchases", () => {
  let game = create(6);
  const revealed: string[] = [];
  for (let i = 1; i <= 10; i++) {
    game.advance(500);
    const save = game.serialise();
    save.state.health = 1;
    game = restore(save);
    game.advance(20000);
    expect(game.snapshot()).toMatchObject({ phase: "lost", earned: 1 });
    revealed.push(
      ...game
        .drainEvents()
        .filter((e) => e.type === "revealed")
        .map((e) => e.system),
    );
    if (i < 10) game.submit({ type: "restart" });
  }
  expect(revealed).toEqual([
    "shop",
    "speed",
    "targeting",
    "potions",
    "upgrades",
  ]);
  game.submit({ type: "upgrade", stat: "range" });
  expect(game.snapshot().meta).toMatchObject({ essence: 0, range: 1 });
});
