import { expect, test } from "vitest";
import { create, restore, type CardId, type Meta } from "../src/sim";
import { driver } from "../src/app";

const rich = (collection: CardId[] = []): Meta => ({
  clears: 19,
  highestTier: 1,
  essence: 100,
  maxHealth: 0,
  range: 0,
  maxSpeed: 2,
  collection,
});

test("Cards are bought with Essence between Runs and kept in the Collection", () => {
  const game = create(5, rich());
  game.submit({ type: "buyCard", card: "piercing" });
  expect(game.snapshot().meta).toMatchObject({
    essence: 100,
    collection: [],
  });
  game.advance(20000);
  const essence = game.snapshot().meta.essence;
  game.drainEvents();
  game.submit({ type: "buyCard", card: "piercing" });
  game.submit({ type: "buyCard", card: "piercing" });
  game.submit({ type: "buyCard", card: "no-such-card" as CardId });
  expect(game.snapshot().meta).toMatchObject({
    essence: essence - 15,
    collection: ["piercing"],
  });
  expect(game.drainEvents().map((e) => e.type)).toEqual([
    "purchase",
    "rejected",
    "rejected",
  ]);
});

test("the Collection survives a reload", () => {
  const data = new Map<string, string>();
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
  };
  const app = driver(6, true, storage);
  app.advance(20000);
  app.buyCard("damageBoost");
  expect(driver(1, true, storage).snapshot().meta).toMatchObject({
    essence: 11,
    collection: ["damageBoost"],
  });
});

test("every fifth Wave opens a Draft of three Deck Cards, and the pick lasts the Run", () => {
  const boosts: CardId[] = ["damageBoost", "speedBoost", "rangeBoost"];
  const game = create(5, rich(boosts));
  expect(game.advance(20000)).toMatchObject({ reason: "waiting" });
  const draft = game.snapshot();
  expect(draft).toMatchObject({ phase: "draft", wave: 6, cards: [] });
  expect([...draft.draft!].sort()).toEqual([...boosts].sort());
  expect(game.drainEvents().at(-1)).toMatchObject({
    type: "draft",
    offer: draft.draft,
  });
  expect(game.advance(100)).toMatchObject({ ticks: 0, reason: "waiting" });
  game.submit({ type: "buy", stat: "damage" });
  game.submit({ type: "pick", card: "piercing" });
  expect(game.snapshot().phase).toBe("draft");
  game.submit({ type: "pick", card: "damageBoost" });
  expect(game.snapshot()).toMatchObject({
    phase: "running",
    draft: [],
    cards: ["damageBoost"],
    shop: { damage: { value: 4, price: 3 } },
  });
  expect(game.drainEvents().map((e) => e.type)).toEqual([
    "rejected",
    "rejected",
    "picked",
  ]);
  game.advance(20000);
  expect(game.snapshot()).toMatchObject({ phase: "draft", wave: 11 });
  expect(game.snapshot().shop!.damage.value).toBeGreaterThanOrEqual(4);
  game.submit({ type: "pick", card: "rangeBoost" });
  game.advance(20000);
  expect(game.snapshot()).toMatchObject({ phase: "draft", wave: 16 });
  game.submit({ type: "pick", card: "speedBoost" });
  game.advance(20000);
  expect(game.snapshot().phase).not.toBe("draft");
  game.submit({ type: "restart" });
  expect(game.snapshot()).toMatchObject({
    cards: [],
    shop: { damage: { value: 1 } },
  });
});

test("a fixed seed draws the same Draft", () => {
  const offer = (seed: number) => {
    const game = create(
      seed,
      rich(["piercing", "frostAura", "critical", "damageBoost", "healthBoost"]),
    );
    game.advance(20000);
    return game.snapshot().draft;
  };
  // Pins the Draft stream: a change here breaks recorded replays.
  expect(offer(5)).toEqual(["critical", "healthBoost", "damageBoost"]);
  expect(offer(1)).toEqual(offer(1));
});

test("an Effect taken in a Run is not offered again in that Run, but Boosts are", () => {
  const game = create(5, rich(["piercing", "frostAura", "damageBoost"]));
  game.advance(20000);
  game.submit({ type: "pick", card: "piercing" });
  game.advance(20000);
  expect([...game.snapshot().draft!].sort()).toEqual([
    "damageBoost",
    "frostAura",
  ]);
  game.submit({ type: "pick", card: "damageBoost" });
  game.advance(20000);
  expect([...game.snapshot().draft!].sort()).toEqual([
    "damageBoost",
    "frostAura",
  ]);
  game.submit({ type: "pick", card: "damageBoost" });
  expect(game.snapshot().shop!.damage.value).toBe(7);
});

// Play to the first Draft with only this Card in the Deck, pick it, and play on.
function withCard(card: CardId, ticks: number) {
  const game = create(5, rich([card]));
  game.advance(20000);
  const at = game.snapshot().tick;
  game.submit({ type: "pick", card });
  game.drainEvents();
  const control = create(5, rich());
  control.advance(at);
  control.drainEvents();
  return [game, control].map((g) => {
    g.advance(ticks);
    return { shots: g.drainEvents().filter((e) => e.type === "shot") };
  });
}

test("Piercing shots also hit a second Enemy", () => {
  const [pierced, control] = withCard("piercing", 400);
  const pairs = (shots: typeof control.shots) =>
    shots.filter((s, i) => shots[i - 1]?.tick === s.tick);
  expect(pairs(control.shots)).toEqual([]);
  expect(pairs(pierced.shots).length).toBeGreaterThan(5);
  for (const s of pairs(pierced.shots))
    expect(pierced.shots.find((t) => t.tick === s.tick)!.id).not.toBe(s.id);
});

test("Frost aura halves the speed of Enemies close to the Tower", () => {
  const game = create(5, rich(["frostAura"]));
  game.advance(20000);
  game.submit({ type: "pick", card: "frostAura" });
  let near = 0;
  for (let i = 0; i < 400 && !near; i++) {
    const before = game.snapshot().enemies;
    game.advance(1);
    for (const e of game.snapshot().enemies) {
      const was = before.find((b) => b.id === e.id);
      if (!was) continue;
      const full = (e.speed * 50) / 1000;
      if (was.distance <= 110) near++;
      expect(was.distance - e.distance).toBeCloseTo(
        was.distance <= 110 ? full / 2 : full,
      );
    }
  }
  expect(near).toBeGreaterThan(0);
});

test("Critical rhythm makes every fourth shot deal triple damage", () => {
  // Fresh Tier 2 Enemies have at least 3 HP after the first Draft.
  const game = create(5, { ...rich(["critical"]), highestTier: 2 }, 2);
  game.advance(20000);
  game.submit({ type: "pick", card: "critical" });
  game.drainEvents();
  game.advance(1000);
  const shots = game.drainEvents().filter((e) => e.type === "shot");
  const first = game.snapshot().shots - shots.length + 1;
  shots.forEach((shot, i) => {
    const before = shot.damage + shot.remainingHp;
    const triple = (first + i) % 4 === 0;
    expect(shot.damage).toBe(Math.min(before, triple ? 3 : 1));
  });
  expect(shots.filter((s) => s.damage === 3).length).toBeGreaterThan(5);
});

test("a Run with a manual Draft choice replays across batches and a mid-Draft restore", () => {
  const deck = rich(["piercing", "frostAura", "critical", "damageBoost"]);
  const direct = create(7, deck);
  while (direct.snapshot().phase === "running") direct.advance(1);
  const draftTick = direct.snapshot().tick;
  direct.submit({ type: "pick", card: "piercing" });
  direct.submit({ type: "pick", card: "piercing" });
  for (let i = 0; i < 500; i++) direct.advance(1);

  const batched = create(7, deck);
  batched.advance(37);
  batched.advance(20000);
  const resumed = restore(JSON.parse(JSON.stringify(batched.serialise())));
  expect(resumed.snapshot()).toMatchObject({ phase: "draft", tick: draftTick });
  resumed.submit({ type: "pick", card: "piercing" });
  resumed.submit({ type: "pick", card: "piercing" });
  resumed.advance(123);
  resumed.advance(377);

  expect(resumed.snapshot()).toEqual(direct.snapshot());
  const events = resumed.drainEvents();
  expect(events).toEqual(direct.drainEvents());
  expect(
    events.filter((e) => e.type === "picked" || e.type === "rejected"),
  ).toMatchObject([
    { type: "picked", card: "piercing", tick: draftTick },
    // The first pick resumes the Run, so the duplicate waits for the next tick.
    { type: "rejected", tick: draftTick + 1, command: { type: "pick" } },
  ]);
});
