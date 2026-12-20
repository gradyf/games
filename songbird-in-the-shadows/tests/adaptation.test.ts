import { expect, test } from "vitest";
import { create, restore, type Traits, type Meta, type Stat } from "../src/sim";
import { returning } from "./returning";

// Has won a Run, so Adaptation is revealed.
const veteran: Meta = { ...returning, highestTier: 2 };

// Play Tier 1 until the given Wave, buying one Shop line whenever Gold
// allows and keeping the first Card offered in each Draft.
function buying(stat: Stat, untilWave: number, meta = veteran) {
  const game = create(6, meta, 1);
  while (game.snapshot().wave < untilWave) {
    const { phase, draft } = game.snapshot();
    if (phase === "draft") game.submit({ type: "pick", card: draft![0] });
    else if (phase !== "running") break;
    game.submit({ type: "buy", stat });
    game.advance(20);
  }
  return game;
}

test("Enemies grow Armoured after Wave 4 against a Damage build and say why", () => {
  const game = buying("damage", 5);
  const adapted = game.drainEvents().filter((e) => e.type === "adapted");
  expect(adapted).toEqual([
    expect.objectContaining({
      type: "adapted",
      wave: 4,
      trait: "armoured",
      level: 1,
      cause: "damage",
      share: 1,
    }),
  ]);
  expect(game.snapshot().traits).toEqual({ armoured: 1 });
  game.advance(200);
  const enemies = game.snapshot().enemies;
  expect(enemies.length).toBeGreaterThan(0);
  for (const enemy of enemies) expect(enemy.traits).toEqual({ armoured: 1 });
});

test("before the first win Enemies never adapt and Traits stay hidden", () => {
  const game = buying("damage", 9, returning);
  expect(game.drainEvents().filter((e) => e.type === "adapted")).toEqual([]);
  const view = game.snapshot();
  expect(view).not.toHaveProperty("traits");
  expect(view.enemies.length).toBeGreaterThan(0);
  for (const enemy of view.enemies) expect(enemy).not.toHaveProperty("traits");
});

test("the first won Run reveals Adaptation", () => {
  const game = create(6, { ...returning, essence: 0 }, 1);
  game.advance(20000);
  game.submit({ type: "restart" });
  game.drainEvents();
  game.advance(30000);
  expect(game.snapshot().phase).toBe("won");
  const reveals = game
    .drainEvents()
    .filter((e) => e.type === "revealed")
    .map((e) => e.system);
  expect(reveals).toEqual(["tiers", "adaptation"]);
  expect(game.snapshot().traits).toEqual({});
});

const piercer: Meta = { ...veteran, collection: ["piercing"] };

test("piercing shots are countered by Shielded ahead of Shop spending", () => {
  const game = buying("damage", 9, piercer);
  expect(game.drainEvents().filter((e) => e.type === "adapted")).toEqual([
    expect.objectContaining({ wave: 4, trait: "armoured", cause: "damage" }),
    expect.objectContaining({ wave: 8, trait: "shielded", cause: "pierce" }),
  ]);
});

// Enemies on the field become tough targets carrying the given Traits.
function toughened(game: ReturnType<typeof create>, traits: Traits) {
  const save = game.serialise();
  for (const enemy of save.state.enemies)
    Object.assign(enemy, { hp: 100, maxHp: 100, traits });
  const field = restore(save);
  field.drainEvents();
  return { field, last: save.state.spawned };
}

test("Armoured blunts every shot and Shielded blunts pierced shots further", () => {
  const game = buying("damage", 9, piercer);
  game.advance(150);
  const { field, last } = toughened(game, { armoured: 3, shielded: 2 });
  expect(field.snapshot().shop!.damage.value).toBe(7);
  field.advance(200);
  // Seven damage: Armoured 3 leaves ceil(4.9) = 5; with Shielded 2, ceil(3.5) = 4.
  const hits = field
    .drainEvents()
    .flatMap((e) => (e.type === "shot" && e.id <= last ? [e] : []));
  expect(hits.map((e) => e.source)).toContain("pierce");
  for (const hit of hits)
    expect(hit.damage).toBe(hit.source === "pierce" ? 4 : 5);
});

test("a Trait strengthens each time its cause dominates, then resets with the Run", () => {
  const game = buying("damage", 17);
  const adapted = game.drainEvents().filter((e) => e.type === "adapted");
  // Waves 9-12 buy nothing (prices doubled), so that check finds no cause.
  expect(
    adapted.map((e) => e.type === "adapted" && [e.wave, e.trait, e.level]),
  ).toEqual([
    [4, "armoured", 1],
    [8, "armoured", 2],
    [16, "armoured", 3],
  ]);
  expect(game.snapshot().traits).toEqual({ armoured: 3 });
  game.advance(30000);
  game.submit({ type: "restart" });
  expect(game.snapshot().traits).toEqual({});
});

test("a Trait stops at level 3", () => {
  const save = create(6, veteran, 1).serialise();
  save.state.traits = { armoured: 3 };
  const game = restore(save);
  while (game.snapshot().wave < 5) {
    game.submit({ type: "buy", stat: "damage" });
    game.advance(20);
  }
  expect(game.drainEvents().filter((e) => e.type === "adapted")).toEqual([]);
  expect(game.snapshot().traits).toEqual({ armoured: 3 });
});

// Spawns of Wave 5 onwards, after a Run that bought only one Shop line.
function laterSpawns(stat: Stat | undefined, meta = veteran) {
  const game = create(6, meta, 1);
  while (game.snapshot().wave < 5) {
    if (stat) game.submit({ type: "buy", stat });
    game.advance(20);
  }
  const { traits, health, spawned } = game.snapshot();
  const first = spawned + 1;
  game.drainEvents();
  game.advance(400);
  const events = game.drainEvents();
  const spawns = events.flatMap((e) =>
    e.type === "spawn" && e.id >= first ? [e] : [],
  );
  return { traits, health, first, spawns, events };
}

test("Attack speed, Range and health purchases earn Thick-skinned, Swift and Savage", () => {
  expect(laterSpawns("attackSpeed").traits).toEqual({ thickSkinned: 1 });
  expect(laterSpawns("range").traits).toEqual({ swift: 1 });
  expect(laterSpawns("maxHealth").traits).toEqual({ savage: 1 });
});

test("Thick-skinned and Swift Enemies spawn tougher and faster, but the Boss never adapts", () => {
  const adapted = create(6, veteran, 1).serialise();
  adapted.state.traits = { thickSkinned: 3, swift: 2 };
  const plain = create(6, veteran, 1);
  const game = restore(adapted);
  plain.advance(200);
  game.advance(200);
  const spawns = (g: typeof game) =>
    g.drainEvents().flatMap((e) => (e.type === "spawn" ? [e] : []));
  const before = spawns(plain);
  const after = spawns(game);
  expect(after.length).toBe(before.length);
  // Wave 1 Enemies on Tier 1 have 2 health: +30% rounds to 3. Swift 2 is +10%.
  after.forEach((e, i) => {
    expect(e.hp).toBe(3);
    expect(e.speed).toBeCloseTo(before[i].speed * 1.1);
  });
  const boss = restore({
    ...adapted,
    state: { ...adapted.state, wave: 20, waveStart: 201, spawned: 19 * 24 },
  });
  boss.advance(201);
  const lead = spawns(boss).find((e) => e.boss)!;
  expect(lead.hp).toBe(75);
  expect(boss.snapshot().enemies.find((e) => e.boss)?.traits).toEqual({});
});

test("a Savage Enemy's breach costs 2 health", () => {
  const { traits, events, first, ...start } = laterSpawns("maxHealth");
  expect(traits).toEqual({ savage: 1 });
  let health = start.health;
  let savage = 0;
  for (const event of events) {
    if (event.type === "heal") health = event.health;
    if (event.type !== "breach") continue;
    if (event.id >= first) {
      expect(health - event.health).toBe(2);
      savage++;
    }
    health = event.health;
  }
  expect(savage).toBeGreaterThan(0);
});

function adapted(traits: Traits, damage: number) {
  const save = create(6, veteran, 1).serialise();
  Object.assign(save.state, {
    traits,
    cards: ["critical", "bomb"],
    abilities: [{ card: "bomb", cooldown: 0, auto: false }],
  });
  save.state.shop.damage.value = damage;
  return restore(save);
}

test("Blastproof blunts blasts, but never below 1 damage", () => {
  const game = adapted({ blastproof: 10 }, 1);
  game.advance(220);
  game.submit({ type: "cast", card: "bomb" });
  game.advance(1);
  const blasts = game.drainEvents().filter((e) => e.type === "blast");
  expect(blasts.length).toBeGreaterThan(0);
  for (const blast of blasts) expect(blast).toMatchObject({ damage: 1 });
});

test("Hardened blunts critical hits", () => {
  const save = adapted({}, 10).serialise();
  save.state.cards = ["critical"];
  const game = restore(save);
  game.advance(200);
  const { field, last } = toughened(game, { hardened: 3 });
  field.advance(200);
  // Critical rhythm triples 10 damage to 30; Hardened 3 leaves 21.
  const hits = field
    .drainEvents()
    .flatMap((e) => (e.type === "shot" && e.id <= last ? [e] : []));
  expect(hits.map((e) => [e.source, e.damage])).toContainEqual([
    "critical",
    21,
  ]);
  for (const hit of hits)
    expect(hit.damage).toBe(hit.source === "critical" ? 21 : 10);
});
