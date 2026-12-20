import { returning } from "./returning";
import { expect, test } from "vitest";
import { create } from "../src/sim";

test("permanent speed upgrades spend Essence between Runs and stop at 4×", () => {
  const game = create(1);
  const unlock = { type: "upgrade", stat: "maxSpeed" } as const;
  game.advance(6000);
  game.submit(unlock);
  game.advance(20000);
  expect(game.snapshot().meta).toMatchObject({ essence: 30, maxSpeed: 2 });
  game.submit(unlock);
  expect(game.snapshot().meta).toMatchObject({ essence: 20, maxSpeed: 3 });
  game.submit(unlock);
  expect(game.snapshot().meta).toMatchObject({ essence: 0, maxSpeed: 4 });
  game.submit({ type: "restart" });
  game.advance(20000);
  game.submit(unlock);
  expect(game.snapshot().meta.maxSpeed).toBe(4);
  expect(game.drainEvents().filter((e) => e.type === "rejected")).toHaveLength(
    2,
  );
});

test("the same commands at the same ticks produce identical Runs at 1× through 4×", () => {
  function play(speed: number) {
    const game = create(5, returning);
    for (let tick = 0; tick < 120; tick += speed) game.advance(speed);
    game.submit({ type: "buy", stat: "damage" });
    game.submit({ type: "target", priority: "fastest" });
    while (game.advance(speed).reason === "budget") {}
    return { state: game.snapshot(), events: game.drainEvents() };
  }
  const baseline = play(1);
  expect(baseline.events.some((e) => e.type === "rejected")).toBe(false);
  for (const speed of [2, 3, 4]) expect(play(speed)).toEqual(baseline);
});
