import { expect, test } from "vitest";
import { create, restore, type CardId, type Meta } from "../src/sim";

const owning = (collection: CardId[]): Meta => ({
  highestTier: 1,
  essence: 0,
  maxHealth: 0,
  range: 0,
  maxSpeed: 2,
  collection,
});

test("a Consumable picked in a Draft is held until used", () => {
  const game = create(5, owning(["firepot", "frostFlask", "draught"]));
  expect(game.advance(20000)).toMatchObject({ reason: "waiting" });
  expect([...game.snapshot().draft].sort()).toEqual([
    "draught",
    "firepot",
    "frostFlask",
  ]);
  game.submit({ type: "pick", card: "firepot" });
  expect(game.snapshot()).toMatchObject({
    phase: "running",
    cards: [],
    consumables: [{ card: "firepot", held: 1 }],
  });
});

// Seed 5 at its first Draft, holding the given Consumables, ready to fight on.
function holding(...picks: CardId[]) {
  const game = create(5, owning(["firepot", "frostFlask", "draught"]));
  for (const card of picks) {
    game.advance(20000);
    game.submit({ type: "pick", card });
  }
  game.drainEvents();
  return game;
}

test("using a Firepot spends it and damages every Enemy on the battlefield", () => {
  const game = holding("firepot");
  game.advance(200);
  const before = game.snapshot().enemies;
  expect(before.length).toBeGreaterThan(1);
  game.drainEvents();
  game.submit({ type: "useConsumable", card: "firepot" });
  game.advance(1);
  const events = game.drainEvents();
  expect(events[0]).toMatchObject({ type: "consumableUsed", card: "firepot" });
  const blasts = events.filter((e) => e.type === "blast");
  expect(blasts.map((e) => e.id).sort()).toEqual(
    before.map((e) => e.id).sort(),
  );
  for (const blast of blasts) {
    const hp = before.find((e) => e.id === blast.id)!.hp;
    expect(blast).toMatchObject({ damage: Math.min(6, hp) });
  }
  expect(game.snapshot().consumables).toEqual([{ card: "firepot", held: 0 }]);
});

test("a Mending draught heals 60 and, like a Potion, is kept at full health", () => {
  const save = holding("draught").serialise();
  const at = (health: number) => {
    Object.assign(save.state, { health, enemies: [] });
    return restore(save);
  };
  const full = at(100);
  full.submit({ type: "useConsumable", card: "draught" });
  full.advance(1);
  expect(full.drainEvents()[0]).toMatchObject({ type: "rejected" });
  expect(full.snapshot().consumables).toEqual([{ card: "draught", held: 1 }]);
  const wounded = at(30);
  wounded.submit({ type: "useConsumable", card: "draught" });
  wounded.advance(1);
  expect(wounded.snapshot()).toMatchObject({
    health: 90,
    consumables: [{ card: "draught", held: 0 }],
  });
  expect(wounded.drainEvents().slice(0, 2)).toMatchObject([
    { type: "consumableUsed", card: "draught" },
    { type: "heal", health: 90 },
  ]);
});

test("a Frost flask stops every Enemy for 8 s", () => {
  const game = holding("frostFlask");
  game.advance(200);
  game.submit({ type: "useConsumable", card: "frostFlask" });
  game.advance(1);
  const distances = () =>
    new Map(game.snapshot().enemies.map((e) => [e.id, e.distance]));
  const frozen = distances();
  expect(frozen.size).toBeGreaterThan(0);
  game.advance(159);
  const held = distances();
  for (const [id, distance] of held)
    if (frozen.has(id)) expect(distance).toBe(frozen.get(id));
  game.advance(1);
  for (const [id, distance] of distances())
    expect(distance).toBeLessThan(held.get(id) ?? 258);
});

test("Consumables stack across Drafts, are spent one at a time, and a new Run starts with none", () => {
  const game = holding("firepot", "firepot");
  expect(game.snapshot().consumables).toEqual([{ card: "firepot", held: 2 }]);
  game.submit({ type: "useConsumable", card: "firepot" });
  game.submit({ type: "useConsumable", card: "frostFlask" });
  game.advance(1);
  expect(
    game
      .drainEvents()
      .map((e) => e.type)
      .slice(0, 2),
  ).toEqual(["consumableUsed", "rejected"]);
  expect(game.snapshot().consumables).toEqual([{ card: "firepot", held: 1 }]);
  game.advance(100000);
  while (game.snapshot().phase === "draft") {
    game.submit({ type: "pick", card: game.snapshot().draft[0] });
    game.advance(100000);
  }
  game.submit({ type: "restart" });
  expect(game.snapshot().consumables).toEqual([]);
});

test("casting Freeze during a Frost flask does not cut the longer freeze short", () => {
  const game = create(5, owning(["frostFlask", "freeze"]));
  for (const card of ["freeze", "frostFlask"] as const) {
    game.advance(20000);
    game.submit({ type: "pick", card });
  }
  game.submit({ type: "useConsumable", card: "frostFlask" });
  game.advance(1);
  game.submit({ type: "cast", card: "freeze" });
  game.advance(1);
  expect(game.snapshot().frozen).toBe(158);
});
