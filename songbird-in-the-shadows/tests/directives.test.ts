import { expect, test, vi } from "vitest";
import { driver, observe } from "../src/app";
import { create, restore, type Directive } from "../src/sim";
import { returning } from "./returning";
const player = { ...returning, clears: 21, directives: [] };
const potion: Directive = {
  enabled: true,
  condition: { type: "health", percent: 99 },
  action: { type: "usePotion" },
};
const target: Directive = {
  enabled: true,
  condition: { type: "wave", wave: 1 },
  action: { type: "target", priority: "fastest" },
};
test("Directives are hidden until clear 21, then saved in order across Runs", () => {
  const game = create(6, { ...player, clears: 20 });
  expect(game.snapshot().meta).not.toHaveProperty("directives");
  game.submit({ type: "setDirectives", directives: [target] });
  game.advance(500);
  expect(
    game
      .drainEvents()
      .filter((e) => e.type === "revealed" || e.type === "rejected"),
  ).toMatchObject([
    { type: "rejected" },
    { type: "revealed", system: "directives" },
  ]);
  game.submit({ type: "setDirectives", directives: [target, potion] });
  game.advance(20000);
  game.submit({ type: "restart" });
  expect(game.snapshot().meta.directives).toEqual([target, potion]);
});
test("top priority gets the only Potion, disabled rules and conflicting targets cannot override it", () => {
  const game = create(5, player);
  game.advance(250);
  game.drainEvents();
  game.submit({ type: "buyPotion" });
  game.submit({
    type: "setDirectives",
    directives: [
      { ...potion, enabled: false },
      potion,
      { ...potion, condition: { type: "wave", wave: 1 } },
      target,
      { ...target, action: { type: "target", priority: "strongest" } },
    ],
  });
  game.advance(2);
  expect(game.snapshot()).toMatchObject({
    targeting: "fastest",
    potions: { held: 0 },
  });
  const events = game.drainEvents();
  expect(events).toContainEqual({ type: "rejected", row: 3, tick: 251 });
  expect(events.filter((e) => e.type === "potionUsed")).toHaveLength(1);
  expect(
    events.filter((e) => e.type === "directiveFired").map((e) => e.row),
  ).toEqual([2, 4]);
});
test("a manual cast beats both Directives and Auto, and later rows see the cooldown", () => {
  const game = create(5, { ...player, collection: ["freeze"] });
  game.advance(20000);
  game.submit({ type: "pick", card: "freeze" });
  game.submit({
    type: "setDirectives",
    directives: [
      {
        enabled: true,
        condition: { type: "wave", wave: 6 },
        action: { type: "cast", card: "freeze" },
      },
      { ...target, condition: { type: "cooling", card: "freeze" } },
    ],
  });
  game.submit({ type: "autoCast", card: "freeze", on: true });
  game.submit({ type: "cast", card: "freeze" });
  game.drainEvents();
  game.advance(1);
  const events = game.drainEvents();
  expect(events.filter((e) => e.type === "cast")).toMatchObject([
    { auto: false },
  ]);
  expect(events.filter((e) => e.type === "directiveFired")).toMatchObject([
    { row: 2 },
  ]);
  expect(events).toContainEqual(
    expect.objectContaining({ type: "rejected", row: 1 }),
  );
});
test("a ready Ability can trigger a cast and a Consumable in one tick, identically after restore", () => {
  const game = create(5, { ...player, collection: ["freeze", "firepot"] });
  for (const card of ["freeze", "firepot"] as const) {
    game.advance(20000);
    game.submit({ type: "pick", card });
  }
  game.advance(1);
  game.drainEvents();
  game.submit({
    type: "setDirectives",
    directives: [
      {
        enabled: true,
        condition: { type: "ready", card: "freeze" },
        action: { type: "cast", card: "freeze" },
      },
      {
        enabled: true,
        condition: { type: "cooling", card: "freeze" },
        action: { type: "useConsumable", card: "firepot" },
      },
    ],
  });
  const other = restore(game.serialise());
  game.advance(40);
  for (let i = 0; i < 40; i++) other.advance(1);
  const events = game.drainEvents();
  expect(events.filter((e) => e.type === "directiveFired")).toMatchObject([
    { row: 1 },
    { row: 2 },
  ]);
  expect(game.snapshot().consumables).toEqual([{ card: "firepot", held: 0 }]);
  expect(other.drainEvents()).toEqual(events);
  expect(other.snapshot()).toEqual(game.snapshot());
});

test("malformed edits cannot replace a working list", () => {
  const game = create(5, { ...player, directives: [target] });
  for (const invalid of [
    { ...target, condition: { type: "wave" as const, wave: 0 } },
    { ...target, action: { type: "cast" as const, card: "firepot" as const } },
    {
      ...target,
      condition: { type: "ready" as const, card: "piercing" as const },
    },
  ])
    game.submit({ type: "setDirectives", directives: [invalid] });
  game.advance(1);
  expect(game.snapshot().meta.directives).toEqual([target]);
  expect(game.drainEvents().filter((e) => e.type === "rejected")).toHaveLength(
    3,
  );
});

test("manual targeting wins its tick and the first enabled rule resumes on the next", () => {
  const game = create(5, { ...player, directives: [target] });
  game.submit({ type: "target", priority: "strongest" });
  game.advance(1);
  expect(game.snapshot().targeting).toBe("strongest");
  expect(game.drainEvents()).toContainEqual({
    type: "rejected",
    row: 1,
    tick: 1,
  });
  game.advance(1);
  expect(game.snapshot().targeting).toBe("fastest");
});

test("a Wave rule waits for a target before spending the Firepot", () => {
  const game = create(5, {
    ...player,
    collection: ["firepot"],
    directives: [
      {
        enabled: true,
        condition: { type: "wave", wave: 6 },
        action: { type: "useConsumable", card: "firepot" },
      },
    ],
  });
  game.advance(20000);
  game.submit({ type: "pick", card: "firepot" });
  game.drainEvents();
  game.advance(1);
  expect(game.snapshot().consumables).toEqual([{ card: "firepot", held: 1 }]);
  game.advance(1);
  const events = game.drainEvents();
  expect(events.some((e) => e.type === "blast" && e.damage > 0)).toBe(true);
  expect(events.filter((e) => e.type === "directiveFired")).toHaveLength(1);
});

test("replay preserves ordered actions at every speed through a Draft, duplicate choice and restart", () => {
  const meta = { ...player, maxSpeed: 4, collection: ["freeze" as const] };
  const rules: Directive[] = [
    target,
    {
      enabled: true,
      condition: { type: "ready", card: "freeze" },
      action: { type: "cast", card: "freeze" },
    },
  ];
  function simulate(batch: number[]) {
    const game = create(5, meta);
    let i = 0;
    function untilStop() {
      while (game.advance(batch[i++ % batch.length]).reason === "budget") {}
      return [game.snapshot(), game.drainEvents()];
    }
    game.submit({ type: "setDirectives", directives: rules });
    const draft = untilStop();
    game.submit({ type: "pick", card: "freeze" });
    game.submit({ type: "pick", card: "freeze" });
    const end = untilStop();
    game.submit({ type: "restart", tier: 1 });
    game.advance(48);
    return [draft, end, [game.snapshot(), game.drainEvents()]];
  }
  const expected = simulate([1]);
  expect(simulate([1, 71, 5, 27])).toEqual(expected);
  let now = 0;
  const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
  try {
    for (const speed of [1, 2, 3, 4]) {
      const data = new Map([
        [
          "songbird:progress",
          JSON.stringify({ version: 7, revision: 1, meta }),
        ],
      ]);
      const app = driver(5, false, {
        getItem: (k) => data.get(k) ?? null,
        setItem: (k, v) => {
          data.set(k, v);
        },
      });
      const view = observe(app);
      for (let i = 1; i < speed; i++) app.faster();
      expect(app.presentation().speed).toBe(speed);
      const frame = () => {
        now += 100;
        return app.frame().current;
      };
      function untilStop() {
        while (frame().phase === "running") {}
        return [view.snapshot(), view.drainEvents()];
      }
      app.setDirectives(rules);
      expect(untilStop()).toEqual(expected[0]);
      app.pick("freeze");
      app.pick("freeze");
      expect(untilStop()).toEqual(expected[1]);
      app.restart();
      app.frame();
      for (let tick = 0; tick < 48; tick += 2 * speed) frame();
      expect([view.snapshot(), view.drainEvents()]).toEqual(expected[2]);
    }
  } finally {
    clock.mockRestore();
  }
});
