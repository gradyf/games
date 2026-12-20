import { returning } from "./returning";
import { expect, test } from "vitest";
import { create, restore } from "../src/sim";

// Three Enemies in range, each best on a different measure.
function field() {
  const game = create(5, returning);
  game.advance(180);
  const save = game.serialise();
  const base = save.state.enemies[0];
  save.state.enemies = [
    { ...base, id: 101, distance: 60, hp: 2, speed: 24 },
    { ...base, id: 102, distance: 150, hp: 12, speed: 8 },
    { ...base, id: 103, distance: 170, hp: 2, speed: 42 },
  ];
  save.state.spawned = save.state.wave * 24;
  save.state.cooldown = 0;
  const staged = restore(save);
  staged.drainEvents();
  return staged;
}
const firstShot = (game: ReturnType<typeof create>) =>
  game.drainEvents().find((e) => e.type === "shot");

test("the Tower attacks the nearest Enemy by default", () => {
  const game = field();
  expect(game.snapshot().targeting).toBe("nearest");
  game.advance(1);
  expect(firstShot(game)).toMatchObject({ id: 101 });
});

test("the strongest setting attacks the Enemy with the most health", () => {
  const game = field();
  game.submit({ type: "target", priority: "strongest" });
  game.advance(1);
  const events = game.drainEvents();
  expect(events[0]).toMatchObject({
    type: "targeted",
    command: { priority: "strongest" },
  });
  expect(events.find((e) => e.type === "shot")).toMatchObject({ id: 102 });
  expect(game.snapshot().targeting).toBe("strongest");
});

test("the fastest setting attacks the quickest Enemy", () => {
  const game = field();
  game.submit({ type: "target", priority: "fastest" });
  game.advance(1);
  expect(firstShot(game)).toMatchObject({ id: 103 });
});

test("ties on the chosen measure fall to the nearer Enemy", () => {
  const game = field();
  game.submit({ type: "target", priority: "fastest" });
  game.advance(1);
  const save = game.serialise();
  const base = save.state.enemies[0];
  save.state.enemies = [
    { ...base, id: 201, distance: 170, speed: 30 },
    { ...base, id: 202, distance: 90, speed: 30 },
  ];
  save.state.cooldown = 0;
  const tied = restore(save);
  tied.drainEvents();
  tied.advance(1);
  expect(firstShot(tied)).toMatchObject({ id: 202 });
});

test("an unknown priority is rejected and the setting is unchanged", () => {
  const game = field();
  game.submit({ type: "target", priority: "weakest" as "nearest" });
  game.advance(1);
  expect(game.drainEvents()[0]).toMatchObject({ type: "rejected" });
  expect(game.snapshot().targeting).toBe("nearest");
});

test("the setting cannot change after a Run ends and resets with the next Run", () => {
  const game = create(5, returning);
  game.submit({ type: "target", priority: "strongest" });
  game.advance(20000); // long enough for any Run to end
  expect(game.snapshot().phase).not.toBe("running");
  game.drainEvents();
  game.submit({ type: "target", priority: "fastest" });
  expect(game.drainEvents()).toMatchObject([{ type: "rejected" }]);
  game.submit({ type: "restart" });
  expect(game.snapshot()).toMatchObject({
    tick: 0,
    phase: "running",
    targeting: "nearest",
  });
});
