import { expect, test } from "vitest";
import { create } from "../src/sim";

test.each([
  [6, 19],
  [1, 30],
])(
  "seed %i banks cleared Waves and pays the win bonus once",
  (seed, earned) => {
    const game = create(seed);
    game.advance(500);
    expect(game.snapshot().meta.essence).toBe(1);
    game.advance(20000);
    game.advance(20000);
    expect(game.snapshot()).toMatchObject({
      earned,
      meta: { essence: earned },
    });
    game.submit({ type: "restart" });
    expect(game.snapshot()).toMatchObject({
      earned: 0,
      meta: { essence: earned },
    });
  },
);

test("permanent upgrades cost more each time and only affect future Runs", () => {
  const game = create(1, {
    clears: 19,
    highestTier: 1,
    maxSpeed: 2,
    essence: 10,
    maxHealth: 0,
    range: 0,
    collection: [],
  });
  const upgrade = { type: "upgrade", stat: "maxHealth" } as const;
  game.submit(upgrade);
  game.advance(20000);
  expect(game.snapshot().meta.essence).toBe(40);
  game.submit(upgrade);
  game.submit(upgrade);
  game.submit(upgrade);
  game.submit({ type: "upgrade", stat: "range" });
  expect(game.snapshot()).toMatchObject({
    earned: 30,
    meta: { essence: 0, maxHealth: 2, range: 1 },
    shop: { maxHealth: { value: 100 } },
  });
  expect(game.drainEvents().filter((e) => e.type === "rejected")).toHaveLength(
    2,
  );
  game.submit({ type: "restart" });
  expect(game.snapshot()).toMatchObject({
    health: 104,
    shop: { maxHealth: { value: 104 }, range: { value: 187 } },
  });
});
