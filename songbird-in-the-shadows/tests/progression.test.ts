import { test, expect } from "vitest";
import { create, type Meta } from "../src/sim";

const fresh: Meta = {
  clears: 19,
  highestTier: 10,
  range: 0,
  maxHealth: 0,
  essence: 0,
  maxSpeed: 2,
  collection: [],
};
test.each([4, 5, 6, 7, 8, 9, 10])(
  "Tier %i earns the first Shop price in Wave 1 without permanent upgrades",
  (tier) => {
    const game = create(1, fresh, tier);
    game.advance(20000);
    const first = game.drainEvents().find((e) => e.type === "waveCleared");
    expect(first?.gold).toBeGreaterThanOrEqual(3);
  },
);

test("surplus Gold buys extra damage only on Boss hits until the Run ends", () => {
  const game = create(1);
  game.advance(3000);
  const before = game.snapshot();
  game.submit({ type: "buy", stat: "bossDamage" });
  game.advance(1);
  expect(game.snapshot().gold).toBe(before.gold! - 60);
  expect(game.snapshot().shop!.bossDamage).toEqual({
    value: 3,
    step: 3,
    price: 120,
  });
  game.advance(20000);
  const events = game.drainEvents();
  const boss = events.find((e) => e.type === "spawn" && e.boss);
  if (boss?.type !== "spawn") throw Error("Missing Boss");
  const shots = events.filter((e) => e.type === "shot");
  expect(shots.find((e) => e.id === boss.id)?.damage).toBe(4);
  expect(
    shots.filter((e) => e.id !== boss.id).every((e) => e.damage === 1),
  ).toBe(true);
  game.submit({ type: "restart" });
  expect(game.snapshot().shop!.bossDamage.value).toBe(0);
});

test("a Tier 6 win banks 35 Essence exactly once", () => {
  const game = create(1, fresh, 6);
  for (const stat of [
    "damage",
    "damage",
    "regeneration",
    "damage",
    "attackSpeed",
    "damage",
    "range",
    "damage",
    "attackSpeed",
    "damage",
    "range",
    "attackSpeed",
    "regeneration",
    "maxHealth",
    "bossDamage",
  ] as const) {
    game.advance(420);
    game.submit({ type: "buy", stat });
  }
  game.advance(20000);
  game.advance(20000);
  expect(game.snapshot()).toMatchObject({
    phase: "won",
    earned: 35,
    meta: { essence: 35 },
  });
});
