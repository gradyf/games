import { expect, test } from "vitest";
import { create, restore } from "../src/sim";

test("only kills earn Gold, including during the first Wave", () => {
  const game = create(5);
  expect(game.snapshot().gold).toBe(0);
  game.advance(180);
  const events = game.drainEvents();
  expect(events.some((e) => e.type === "breach")).toBe(true);
  const kills = events.filter((e) => e.type === "kill");
  expect(kills.length).toBeGreaterThan(0);
  expect(game.snapshot().gold).toBe(kills.length);
});

test("ordered purchases pay escalating prices and reject overspending", () => {
  const game = create(5);
  game.advance(250);
  const before = game.snapshot();
  expect(before.gold).toBeGreaterThanOrEqual(9);
  game.drainEvents();
  for (let i = 0; i < 3; i++) game.submit({ type: "buy", stat: "damage" });
  game.advance(1);
  expect(game.snapshot().gold).toBe(before.gold - 9);
  expect(game.snapshot().shop.damage).toMatchObject({ value: 3, price: 12 });
  expect(
    game
      .drainEvents()
      .slice(0, 3)
      .map((e) => e.type),
  ).toEqual(["purchase", "purchase", "rejected"]);
  game.advance(200);
  expect(game.snapshot().enemies.every((e) => e.hp > 0)).toBe(true);
  expect(
    game.drainEvents().filter((e) => e.type === "kill").length,
  ).toBeGreaterThan(6);
});

test("range reaches a distant Enemy and attack speed shortens the next interval", () => {
  const game = create(5);
  game.advance(180);
  const save = game.serialise();
  save.state.enemies = [{ ...save.state.enemies[0], distance: 195 }];
  save.state.cooldown = 0;
  const upgraded = restore(save);
  upgraded.drainEvents();
  upgraded.submit({ type: "buy", stat: "range" });
  upgraded.submit({ type: "buy", stat: "attackSpeed" });
  upgraded.advance(10);
  expect(
    upgraded
      .drainEvents()
      .filter((e) => e.type === "shot")
      .map((e) => e.tick),
  ).toEqual([181, 190]);
});

test("max health preserves missing health and regeneration heals up to the new limit", () => {
  const game = create(5);
  game.advance(180);
  const save = game.serialise();
  save.state.health = 99;
  save.state.enemies = [];
  save.state.spawned = 24;
  const upgraded = restore(save);
  upgraded.submit({ type: "buy", stat: "maxHealth" });
  upgraded.submit({ type: "buy", stat: "regeneration" });
  upgraded.advance(99);
  expect(upgraded.snapshot().health).toBe(109);
  upgraded.advance(1);
  expect(upgraded.snapshot().health).toBe(110);
  upgraded.advance(5);
  expect(upgraded.snapshot().health).toBe(110);
});
