import { expect, test } from "vitest";
import { create, restore } from "../src/sim";

test("a Tower fires automatically and stops when the Wave clears", () => {
  const game = create(1);
  game.advance(2000);
  expect(game.snapshot()).toMatchObject({ phase: "won", enemies: [] });
  expect(game.snapshot().health).toBeGreaterThan(0);
  expect(game.drainEvents()).toContainEqual(
    expect.objectContaining({ type: "shot" }),
  );
});
test("a breached Tower loses exactly once", () => {
  const game = create(6);
  game.advance(2000);
  expect(game.snapshot()).toMatchObject({ phase: "lost", health: 0 });
  expect(game.drainEvents().filter((e) => e.type === "lost")).toHaveLength(1);
  game.advance(10);
  expect(game.drainEvents()).toEqual([]);
});
test("the same commands replay across batches and restore boundaries", () => {
  const game = create(6);
  game.submit({ type: "restart" });
  game.advance(42);
  const resumed = restore(JSON.parse(JSON.stringify(game.serialise())));
  resumed.advance(2000);
  resumed.submit({ type: "restart" });
  resumed.advance(80);
  const direct = create(6);
  direct.submit({ type: "restart" });
  for (let i = 0; i < 2042; i++) direct.advance(1);
  direct.submit({ type: "restart" });
  direct.advance(80);
  expect(resumed.snapshot()).toMatchObject({ tick: 80, seed: 3908926638 });
  expect(resumed.snapshot()).toEqual(direct.snapshot());
  const events = resumed.drainEvents();
  expect(events).toEqual(direct.drainEvents());
  expect(events.slice(9, 12)).toEqual([
    { type: "shot", tick: 46, id: 7 },
    { type: "shot", tick: 56, id: 7 },
    { type: "kill", tick: 56, id: 7 },
  ]);
  expect(events[events.findIndex((e) => e.type === "restart") + 1]).toEqual({
    type: "spawn",
    tick: 1,
    id: 1,
    angle: 36.8465321988333,
    speed: 41,
  });
  expect(events.slice(0, 2)).toMatchObject([
    { type: "rejected", tick: 1 },
    { type: "spawn", tick: 1, id: 1, angle: 29.571814849041402, speed: 32 },
  ]);
});
