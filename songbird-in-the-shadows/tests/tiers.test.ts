import { expect, test } from "vitest";
import { create } from "../src/sim";

test("only wins unlock the next Tier, and locked Tiers cannot start", () => {
  const game = create(6);
  game.advance(20000);
  expect(game.snapshot().meta.highestTier).toBeUndefined();
  game.submit({ type: "restart", tier: 2 });
  expect(game.snapshot().phase).toBe("lost");
  game.submit({ type: "restart" });
  game.advance(20000);
  expect(game.snapshot()).toMatchObject({
    phase: "won",
    meta: { highestTier: 2 },
  });
  game.submit({ type: "restart", tier: 2 });
  expect(game.snapshot()).toMatchObject({ tier: 2, phase: "running" });
});

test("higher Tiers strengthen Enemies and introduce faster violet darts", () => {
  const opening = (tier: number) => {
    const game = create(
      1,
      {
        clears: 19,
        highestTier: 3,
        maxSpeed: 2,
        essence: 0,
        maxHealth: 0,
        range: 0,
        collection: [],
      },
      tier,
    );
    game.advance(1);
    return game.snapshot().enemies;
  };
  const first = opening(1);
  const second = opening(2);
  expect(second[0].hp).toBeGreaterThan(first[0].hp);
  expect(opening(3)[0].hp).toBeGreaterThan(second[0].hp);
  expect(first.some((e) => e.dart)).toBe(false);
  expect(second.find((e) => e.dart)?.speed).toBeGreaterThan(
    Math.max(...second.filter((e) => !e.dart).map((e) => e.speed)),
  );
});
