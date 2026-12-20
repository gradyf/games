import { test, expect } from "vitest";
import { create, restore, tickMs } from "../src/sim";

test("Tier 2 mixes tougher escorts into later Waves without changing the opening", () => {
  const g = create(
    1,
    {
      highestTier: 2,
      essence: 0,
      collection: [],
      range: 1,
      maxHealth: 1,
      maxSpeed: 2,
    },
    2,
  );
  g.advance(20000);
  const events = g.drainEvents();
  const waves: number[][] = [[]];
  for (const e of events) {
    if (e.type === "waveCleared") waves.push([]);
    if (e.type === "spawn" && !e.dart) waves.at(-1)!.push(e.hp);
  }
  expect(new Set(waves[0])).toEqual(new Set([3]));
  expect(new Set(waves[5])).toEqual(new Set([3, 4]));
});

test("the Boss survives the opening volley even with attack speed and damage upgrades", () => {
  const g = create(1);
  for (const stat of [
    "damage",
    "attackSpeed",
    "range",
    "damage",
    "attackSpeed",
    "damage",
  ] as const) {
    g.advance(600);
    g.submit({ type: "buy", stat });
  }
  const save = g.serialise();
  const resumed = restore(save);
  while (resumed.advance(17).reason === "budget") {}
  g.advance(20000);
  const events = g.drainEvents();
  expect(resumed.snapshot()).toEqual(g.snapshot());
  expect(resumed.drainEvents()).toEqual(events);
  expect(events.some((e) => e.type === "rejected")).toBe(false);
  const boss = events.find((e) => e.type === "spawn" && e.boss);
  if (boss?.type !== "spawn") throw Error("Boss never spawned");
  const kill = events.find((e) => e.type === "kill" && e.id === boss.id);
  expect(g.snapshot().phase).toBe("won");
  if (!kill) throw Error("Boss reached the Tower");
  expect((kill.tick - boss.tick) * tickMs).toBeGreaterThanOrEqual(15000);
});
