import { expect, test } from "vitest";
import { driver } from "../src/app";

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
    highestTier: 1,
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
  const app = driver(5, true, storage);
  app.advance(20000);
  storage.setItem = () => {
    throw Error("full");
  };
  app.upgrade("range");
  expect(app.saveWarning()).toContain("saved");
  expect(driver(5, true, storage).snapshot().meta.essence).toBe(19);
});
