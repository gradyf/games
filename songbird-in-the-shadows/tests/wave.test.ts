import { expect, test } from "vitest";
import { create, restore } from "../src/sim";

test("a Run continues after the first Wave with damage intact", () => {
  const game = create(1);
  let before = game.snapshot();
  for (let tick = 0; tick < 600; tick++) {
    before = game.snapshot();
    game.advance(1);
    if (game.snapshot().wave !== 1) break;
  }
  expect(before.wave).toBe(1);
  expect(before.health).toBeLessThan(100);
  expect(game.snapshot()).toMatchObject({ phase: "running", wave: 2 });
  expect(game.snapshot().health).toBe(before.health);
});

test("a Tower fires automatically and wins only after defeating the Boss Wave", () => {
  const game = create(1);
  for (let wave = 1; wave <= 19; wave++) {
    expect(game.snapshot().wave).toBe(wave);
    for (let i = 0; i < 60 && game.snapshot().wave === wave; i++)
      game.advance(10);
  }
  expect(game.snapshot()).toMatchObject({ wave: 20, phase: "running" });
  game.advance(1);
  const enemies = game.snapshot().enemies;
  expect(enemies.filter((e) => e.boss)).toHaveLength(1);
  expect(enemies[0].hp).toBeGreaterThan(4 * enemies[1].hp);
  game.advance(20000);
  expect(game.snapshot()).toMatchObject({
    phase: "won",
    wave: 20,
    enemies: [],
  });
  expect(game.snapshot().health).toBeGreaterThan(0);
  expectEnded(game, "won");
});

test("batched playback reports each Wave clear before victory", () => {
  const game = create(1);
  game.advance(20000);
  const events = game.drainEvents();
  const clears = events.filter((e) => e.type === "waveCleared");
  expect(clears.map((e) => e.wave)).toEqual(
    Array.from({ length: 20 }, (_, i) => i + 1),
  );
  expect(clears.at(-1)).toEqual({
    health: game.snapshot().health,
    kills: game.snapshot().kills,
    gold: game.snapshot().gold,
    reward: 11,
    type: "waveCleared",
    wave: 20,
    tick: game.snapshot().tick,
  });
  expect(events.at(-1)?.type).toBe("won");
});

test("a breached Tower loses exactly once", () => {
  const game = create(6);
  game.advance(20000);
  expect(game.snapshot()).toMatchObject({ phase: "lost", health: 0 });
  expectEnded(game, "lost");
});

function expectEnded(game: ReturnType<typeof create>, outcome: "won" | "lost") {
  const events = game.drainEvents();
  expect(events.filter((e) => e.type === "won" || e.type === "lost")).toEqual([
    { type: outcome, tick: game.snapshot().tick },
  ]);
  expect(events.at(-1)?.type).toBe(outcome);
  expect(game.advance(10).ticks).toBe(0);
  expect(game.drainEvents()).toEqual([]);
}

test("the same commands replay across batches and restore boundaries", () => {
  const game = create(6);
  game.submit({ type: "restart" });
  game.advance(42);
  const resumed = restore(JSON.parse(JSON.stringify(game.serialise())));
  resumed.advance(20000);
  resumed.submit({ type: "restart" });
  resumed.advance(80);
  const direct = create(6);
  direct.submit({ type: "restart" });
  for (let i = 0; i < 20042; i++) direct.advance(1);
  direct.submit({ type: "restart" });
  direct.advance(80);
  expect(resumed.snapshot()).toMatchObject({ tick: 80, seed: 3908926638 });
  expect(resumed.snapshot()).toEqual(direct.snapshot());
  const events = resumed.drainEvents();
  expect(events).toEqual(direct.drainEvents());
  expect(events.slice(9, 12)).toEqual([
    {
      type: "shot",
      tick: 37,
      id: 7,
      damage: 1,
      remainingHp: 1,
      source: "plain",
    },
    {
      type: "shot",
      tick: 47,
      id: 7,
      damage: 1,
      remainingHp: 0,
      source: "plain",
    },
    { type: "kill", tick: 47, id: 7 },
  ]);
  expect(events[events.findIndex((e) => e.type === "restart") + 1]).toEqual({
    type: "spawn",
    tick: 1,
    id: 1,
    angle: 36.8465321988333,
    speed: 41,
    boss: false,
    dart: false,
    hp: 2,
  });
  expect(events.slice(0, 2)).toMatchObject([
    { type: "rejected", tick: 1 },
    { type: "spawn", tick: 1, id: 1, angle: 29.571814849041402, speed: 32 },
  ]);
});

test("a lethal breach on the final killing shot takes precedence over victory", () => {
  const game = create(1);
  const winningTick = create(1).advance(20000).ticks;
  game.advance(winningTick - 1);
  const save = game.serialise();
  expect(game.snapshot().enemies).toHaveLength(1);
  const last = save.state.enemies[0];
  last.distance = 28.1;
  save.state.health = 1;
  const clash = restore(save);
  clash.drainEvents();
  expect(clash.advance(100).ticks).toBe(1);
  expect(clash.drainEvents().map((e) => e.type)).toEqual([
    "shot",
    "kill",
    "breach",
    "lost",
  ]);
  expect(clash.snapshot()).toMatchObject({
    health: 0,
    phase: "lost",
    enemies: [],
  });
});

test("equally near Enemies are targeted by lowest ID across tick batches", () => {
  for (const batch of [1, 37]) {
    const game = create(10);
    for (let i = 0; i < 37; i += batch) game.advance(batch);
    const enemies = game.snapshot().enemies;
    const nearest = Math.min(...enemies.map((e) => e.distance));
    expect(
      enemies.filter((e) => e.distance === nearest).map((e) => e.id),
    ).toEqual([6, 7, 8]);
    expect(game.drainEvents().filter((e) => e.type === "shot")).toEqual([
      {
        type: "shot",
        tick: 37,
        id: 6,
        damage: 1,
        remainingHp: 1,
        source: "plain",
      },
    ]);
  }
});
