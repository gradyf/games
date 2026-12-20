import { expect, test } from "vitest";
import { create, restore, type CardId, type Meta } from "../src/sim";

const meta = (collection: CardId[]): Meta => ({
  clears: 19,
  highestTier: 1,
  essence: 0,
  maxHealth: 0,
  range: 0,
  maxSpeed: 2,
  collection,
});

// Play seed 5 to its first Draft with only this Ability in the Deck, and keep it.
function holding(card: CardId) {
  const game = create(5, meta([card]));
  game.advance(20000);
  expect(game.snapshot().draft).toEqual([card]);
  game.submit({ type: "pick", card });
  game.drainEvents();
  return game;
}

test("picking an Ability Card gives the Tower a ready Ability for the Run", () => {
  const game = holding("bomb");
  expect(game.snapshot().abilities).toEqual([
    { card: "bomb", cooldown: 0, auto: false },
  ]);
  game.advance(20000);
  game.submit({ type: "restart" });
  expect(game.snapshot().abilities).toEqual([]);
});

test("a click casts a ready Ability, then it waits out its cooldown", () => {
  const game = holding("bomb");
  // Step until some Enemies are inside the 120 blast radius and some outside.
  const inside = () =>
    game.snapshot().enemies.filter((e) => e.distance <= 120).length;
  while (!(inside() && inside() < game.snapshot().enemies.length))
    expect(game.advance(1).ticks).toBe(1);
  const before = game.snapshot();
  const near = before.enemies.filter((e) => e.distance <= 120);
  game.submit({ type: "cast", card: "bomb" });
  game.submit({ type: "cast", card: "bomb" });
  game.advance(1);
  const events = game.drainEvents();
  expect(events.filter((e) => e.type === "cast")).toEqual([
    expect.objectContaining({
      card: "bomb",
      auto: false,
      tick: before.tick + 1,
      command: expect.objectContaining({ type: "cast", card: "bomb" }),
    }),
  ]);
  expect(events.filter((e) => e.type === "rejected")).toHaveLength(1);
  // The blast hits every Enemy within its radius for 3 damage, and no other.
  const blasted = events.filter((e) => e.type === "blast");
  expect(blasted.map((e) => e.id)).toEqual(near.map((e) => e.id));
  for (const e of blasted) {
    const hp = near.find((n) => n.id === e.id)!.hp;
    expect(e).toMatchObject({
      damage: Math.min(3, hp),
      remainingHp: hp - Math.min(3, hp),
    });
  }
  expect(game.snapshot().abilities![0].cooldown).toBe(400);
  // Cast at tick T, still cooling at T + 399, ready again at T + 400 (20 s).
  game.advance(398);
  game.submit({ type: "cast", card: "bomb" });
  game.advance(1);
  expect(game.drainEvents().filter((e) => e.type === "rejected")).toHaveLength(
    1,
  );
  game.submit({ type: "cast", card: "bomb" });
  game.advance(1);
  expect(game.drainEvents().filter((e) => e.type === "cast")).toHaveLength(1);
});

test("Freeze holds every Enemy still for 4 seconds", () => {
  const game = holding("freeze");
  game.advance(100);
  game.submit({ type: "cast", card: "freeze" });
  game.advance(1);
  const frozen = game.snapshot().enemies;
  expect(frozen.length).toBeGreaterThan(0);
  game.advance(79);
  const still = game.snapshot().enemies;
  for (const e of still) {
    const was = frozen.find((f) => f.id === e.id);
    if (was) expect(e.distance).toBe(was.distance);
  }
  game.advance(1);
  const moving = game.snapshot().enemies;
  const sample = moving.find((e) => still.some((s) => s.id === e.id))!;
  expect(sample.distance).toBeLessThan(
    still.find((s) => s.id === sample.id)!.distance,
  );
  expect(game.snapshot().abilities![0].cooldown).toBe(500 - 80);
});

test("Heal restores 25 health, up to the Tower's maximum", () => {
  const game = holding("heal");
  const healed = () =>
    game
      .drainEvents()
      .filter((e) => e.type === "heal")
      .map((e) => e.health);
  expect(game.snapshot().health).toBe(76);
  game.submit({ type: "cast", card: "heal" });
  game.advance(1);
  expect(healed()).toEqual([100]);
  // Play on, past the 30 s cooldown, until the Tower is hurt again.
  game.advance(600);
  while (game.snapshot().health >= 75 && game.advance(20).ticks);
  const { health } = game.snapshot();
  expect(health).toBeLessThan(75);
  game.submit({ type: "cast", card: "heal" });
  game.advance(1);
  expect(healed()).toEqual([health + 25]);
});

test("Heal at full health still uses its cooldown but heals nothing", () => {
  const save = holding("heal").serialise();
  save.state.health = save.state.shop.maxHealth.value;
  const game = restore(save);
  game.submit({ type: "cast", card: "heal" });
  game.advance(1);
  const events = game.drainEvents();
  expect(events.filter((e) => e.type === "cast")).toHaveLength(1);
  expect(events.filter((e) => e.type === "heal")).toEqual([]);
  expect(game.snapshot().abilities![0].cooldown).toBe(600);
});

test("an Ability switched to fire on its own casts whenever it is ready", () => {
  const game = holding("bomb");
  game.submit({ type: "autoCast", card: "freeze", on: true });
  game.submit({ type: "autoCast", card: "bomb", on: true });
  game.advance(1000);
  const events = game.drainEvents();
  expect(events.filter((e) => e.type === "rejected")).toHaveLength(1);
  const casts = events.filter((e) => e.type === "cast");
  const first = casts[0].tick;
  expect(casts).toEqual(
    [0, 400, 800].map((t) =>
      expect.objectContaining({ card: "bomb", auto: true, tick: first + t }),
    ),
  );
  expect(game.snapshot().abilities![0].auto).toBe(true);
  game.submit({ type: "autoCast", card: "bomb", on: false });
  game.advance(1000);
  expect(game.drainEvents().filter((e) => e.type === "cast")).toEqual([]);
});

test("a click and an automatic cast in the same tick cast once, from the click", () => {
  const game = holding("bomb");
  game.submit({ type: "cast", card: "bomb" });
  game.advance(1);
  game.submit({ type: "autoCast", card: "bomb", on: true });
  // The Ability becomes ready on the 400th tick after the first cast.
  game.advance(399);
  game.drainEvents();
  game.submit({ type: "cast", card: "bomb" });
  game.advance(1);
  const casts = game.drainEvents().filter((e) => e.type === "cast");
  expect(casts).toEqual([expect.objectContaining({ auto: false })]);
  expect(game.snapshot().abilities![0].cooldown).toBe(400);
});

test("an Ability already taken is not offered again in that Run", () => {
  const game = create(5, meta(["bomb", "damageBoost"]));
  game.advance(20000);
  game.submit({ type: "pick", card: "bomb" });
  game.advance(20000);
  expect(game.snapshot()).toMatchObject({
    phase: "draft",
    draft: ["damageBoost"],
  });
});
