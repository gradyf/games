import { returning } from "./returning";
import { bossPlan, purchaseInterval } from "./bossPlan";
import { test, expect } from "vitest";
import { create, restore, tickMs } from "../src/sim";

test("Tier 2 mixes tougher escorts into later Waves without changing the opening", () => {
  const g = create(
    1,
    {
      clears: 19,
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
  const g = create(1, returning);
  for (const [stat] of bossPlan) {
    g.advance(purchaseInterval);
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

test("a fresh Collection can reach and clear Tier 4 through Shop purchases", () => {
  const game = create(1);
  for (let tier = 1; tier <= 4; tier++) {
    if (tier > 1) game.submit({ type: "restart", tier });
    expect(game.snapshot().tier ?? 1).toBe(tier);
    expect(game.snapshot().phase).toBe("running");
    const plan = [
      ...Array<"damage">(tier).fill("damage"),
      "attackSpeed",
      "range",
      "regeneration",
      "maxHealth",
      "attackSpeed",
      "damage",
      "range",
      "attackSpeed",
      "regeneration",
      "range",
      "maxHealth",
      "regeneration",
      "attackSpeed",
    ] as const;
    let index = 0;
    while (index < plan.length && game.advance(20).reason === "budget") {
      const { shop, gold } = game.snapshot();
      const stat = plan[index];
      if (shop && gold !== undefined && gold >= shop[stat].price) {
        game.submit({ type: "buy", stat });
        index++;
      }
    }
    game.advance(20000);
    expect(game.snapshot()).toMatchObject({
      phase: "won",
      meta: { highestTier: tier + 1 },
    });
    const events = game.drainEvents();
    expect(events.some((e) => e.type === "rejected")).toBe(false);
    const spawns = events.filter((e) => e.type === "spawn");
    const boss = spawns.find((e) => e.boss);
    if (tier === 1) {
      expect(boss).toMatchObject({ hp: 75, speed: 3.8 });
      expect(new Set(spawns.slice(-8).map((e) => e.hp))).toEqual(
        new Set([1, 2, 4]),
      );
      game.submit({ type: "upgrade", stat: "maxHealth" });
      game.submit({ type: "upgrade", stat: "range" });
    } else {
      expect(boss).toMatchObject({ hp: [0, 0, 132, 176, 220][tier], speed: 7 });
      expect([
        ...new Set(spawns.filter((e) => e.dart).map((e) => e.speed)),
      ]).toEqual([54, 60, 66, 72]);
    }
  }
});
