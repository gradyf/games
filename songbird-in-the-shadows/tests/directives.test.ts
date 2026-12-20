import { expect, test } from "vitest";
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
      potion,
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
