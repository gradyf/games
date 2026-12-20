import { expect, test } from "vitest";
import { openProgress } from "../src/progress";
import { driver, startDriver } from "../src/app";

const key = "songbird:progress";
function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
  };
}

test("reload banks five Waves and starts fresh, with no repeat victory credit", () => {
  const storage = memory();
  const app = driver(1, true, storage);
  app.advance(2350);
  expect(driver(1, true, storage).snapshot()).toMatchObject({
    tick: 0,
    earned: 0,
    meta: { essence: 5 },
  });
  app.advance(20000);
  app.restart();
  expect(driver(5, true, storage).snapshot().meta.essence).toBe(30);
});

test("an older tab cannot overwrite newer progress", () => {
  const storage = memory();
  const stale = driver(5, true, storage);
  driver(1, true, storage).advance(20000);
  stale.advance(500);
  expect(stale.saveWarning()).toContain("Reload");
  expect(driver(1, true, storage).snapshot().meta.essence).toBe(30);
});

test("migrate an Essence-only save and recover the last good copy after corruption", () => {
  const storage = memory();
  storage.setItem(
    key,
    JSON.stringify({ version: 1, revision: 7, meta: { essence: 12 } }),
  );
  const app = driver(5, true, storage);
  app.advance(500);
  expect(driver(1, true, storage).snapshot().meta).toEqual({
    essence: 13,
    clears: 20,
    maxSpeed: 2,
    maxHealth: 0,
    range: 0,
    collection: [],
  });
  storage.setItem(key, "{");
  const recovered = driver(1, true, storage);
  expect(recovered.snapshot().meta.essence).toBe(12);
  expect(recovered.saveWarning()).toContain("backup");
  recovered.advance(500);
  expect(driver(1, true, storage).snapshot().meta.essence).toBe(13);
});

test("newer saves stay untouched even with a valid backup", () => {
  const storage = memory();
  const app = driver(1, true, storage);
  app.advance(500);
  app.advance(500);
  const future = JSON.stringify({ version: 99 });
  storage.setItem(key, future);
  const older = driver(1, true, storage);
  older.advance(500);
  expect(older.snapshot().meta.essence).toBe(1);
  expect(older.saveWarning()).toContain("newer");
  expect(storage.getItem(key)).toBe(future);
});

test("failed writes warn the player and leave saved progress intact", () => {
  const storage = memory();
  const app = driver(6, true, storage);
  app.advance(20000);
  storage.setItem = () => {
    throw Error("full");
  };
  app.upgrade("range");
  expect(app.saveWarning()).toContain("saved");
  expect(driver(6, true, storage).snapshot().meta.essence).toBe(19);
});

test("Tier 6 saves its first extra Essence once after four clears", () => {
  const storage = memory();
  storage.setItem(
    key,
    JSON.stringify({
      version: 5,
      revision: 1,
      meta: {
        highestTier: 6,
        range: 1,
        maxHealth: 1,
        essence: 23,
        maxSpeed: 4,
        collection: [],
      },
    }),
  );
  const app = startDriver(1, true, openProgress(storage), 6);
  app.advance(2100);
  expect(app.snapshot()).toMatchObject({ wave: 5, earned: 5 });
  app.advance(1);
  expect(driver(2, true, storage).snapshot()).toMatchObject({
    earned: 0,
    meta: { essence: 28 },
  });
});

test("version 6 players can save rules while paused before the next tick", () => {
  const storage = memory();
  storage.setItem(
    key,
    JSON.stringify({
      version: 6,
      revision: 4,
      meta: {
        highestTier: 1,
        essence: 2,
        range: 0,
        maxHealth: 0,
        maxSpeed: 2,
        collection: [],
        clears: 21,
      },
    }),
  );
  const app = driver(1, true, storage);
  expect(app.snapshot().meta.directives).toEqual([]);
  app.setDirectives([
    {
      enabled: true,
      condition: { type: "wave", wave: 1 },
      action: { type: "target", priority: "strongest" },
    },
  ]);
  const reloaded = driver(1, true, storage);
  reloaded.advance(1);
  expect(reloaded.snapshot().targeting).toBe("strongest");
});
