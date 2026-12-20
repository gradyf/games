import { returning } from "./returning";
import { expect, test } from "vitest";
import { create, restore } from "../src/sim";

test("each Potion in a Run costs more than the last and is held once bought", () => {
  const game = create(5, returning);
  game.advance(400);
  const gold = game.snapshot().gold!;
  expect(gold).toBeGreaterThanOrEqual(15);
  expect(game.snapshot().potions).toEqual({ held: 0, price: 5 });
  game.drainEvents();
  game.submit({ type: "buyPotion" });
  game.submit({ type: "buyPotion" });
  game.advance(1);
  expect(game.snapshot().potions).toEqual({ held: 2, price: 15 });
  expect(game.drainEvents().slice(0, 2)).toMatchObject([
    { type: "purchase", price: 5, balance: gold - 5 },
    { type: "purchase", price: 10, balance: gold - 15 },
  ]);
});

// Seed 5 with every Enemy removed, so only the Potion changes health.
function wounded(health: number, held: number) {
  const game = create(5, returning);
  game.advance(180);
  const save = game.serialise();
  Object.assign(save.state, { health, enemies: [] });
  save.state.potions.held = held;
  const quiet = restore(save);
  quiet.drainEvents();
  return quiet;
}

test("using a Potion heals the Tower 30 health, up to its max health", () => {
  const game = wounded(50, 2);
  game.submit({ type: "usePotion" });
  game.advance(1);
  expect(game.snapshot()).toMatchObject({ health: 80, potions: { held: 1 } });
  expect(game.drainEvents()).toEqual([
    expect.objectContaining({ type: "potionUsed", tick: 181 }),
    { type: "heal", tick: 181, health: 80 },
  ]);
  game.submit({ type: "usePotion" });
  game.advance(1);
  expect(game.snapshot()).toMatchObject({ health: 100, potions: { held: 0 } });
});

test("a Potion is kept when none is held or the Tower is at full health", () => {
  const empty = wounded(50, 0);
  empty.submit({ type: "usePotion" });
  empty.advance(1);
  expect(empty.snapshot().health).toBe(50);
  expect(empty.drainEvents().map((e) => e.type)).toEqual(["rejected"]);
  const full = wounded(100, 1);
  full.submit({ type: "usePotion" });
  full.advance(1);
  expect(full.snapshot().potions!.held).toBe(1);
  expect(full.drainEvents().map((e) => e.type)).toEqual(["rejected"]);
});

test("Potions cannot be bought without the Gold, and a new Run starts with none", () => {
  const game = create(5, returning);
  game.advance(100);
  expect(game.snapshot().gold).toBeLessThan(5);
  game.drainEvents();
  game.submit({ type: "buyPotion" });
  game.advance(1);
  expect(game.drainEvents()[0]).toMatchObject({ type: "rejected" });
  game.advance(300);
  game.submit({ type: "buyPotion" });
  game.advance(20000);
  expect(game.snapshot().potions).toEqual({ held: 1, price: 10 });
  game.submit({ type: "restart" });
  expect(game.snapshot().potions).toEqual({ held: 0, price: 5 });
});
