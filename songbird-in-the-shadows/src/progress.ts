import {
  validDirectives,
  totalWaves,
  milestones,
  isCard,
  type Meta,
  baseMaxSpeed,
  speedCap,
} from "./sim";

export type ProgressStorage = Pick<Storage, "getItem" | "setItem"> & {
  writable?: () => boolean;
};
const key = "songbird:progress";
const backup = key + ":backup";
const version = 7;
type Save = { revision: number; meta: Meta };

function natural(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function decode(raw: string | null): Save | "newer" | undefined {
  if (!raw) return;
  try {
    const data = JSON.parse(raw);
    if (data.version > version) return "newer";
    // Apply each format change in order before validating the current shape.
    if (data.version === 1) {
      data.meta = { essence: data.meta.essence, maxHealth: 0, range: 0 };
      data.version = 2;
    }
    if (data.version === 2) {
      data.meta.highestTier = 1;
      data.version = 3;
    }
    if (data.version === 3) {
      data.meta.maxSpeed = baseMaxSpeed;
      data.version = 4;
    }
    if (data.version === 4) {
      data.meta.collection = [];
      data.version = 5;
    }
    if (data.version === 5) {
      // All these systems were already usable in older versions.
      data.meta.clears = milestones.consumables;
      data.version = 6;
    }
    if (data.version === 6) {
      data.meta.directives = [];
      data.version = 7;
    }
    const { revision, meta } = data;
    if (
      data.version === version &&
      natural(revision) &&
      natural(meta?.clears) &&
      validDirectives(meta.directives, totalWaves) &&
      (meta.clears >= milestones.directives || !meta.directives.length) &&
      natural(meta.essence) &&
      natural(meta.maxHealth) &&
      natural(meta.range) &&
      natural(meta.highestTier) &&
      meta.highestTier > 0 &&
      natural(meta.maxSpeed) &&
      meta.maxSpeed >= baseMaxSpeed &&
      meta.maxSpeed <= speedCap &&
      Array.isArray(meta.collection) &&
      meta.collection.every(isCard) &&
      new Set(meta.collection).size === meta.collection.length
    )
      return { revision, meta };
  } catch {
    return;
  }
}

export function openProgress(storage: ProgressStorage) {
  let warning = "";
  let blocked = false;
  let raw: string | null = null;
  let saved: Save | undefined;
  let validPrimary = false;
  function block(message: string) {
    blocked = true;
    warning = message;
  }
  try {
    raw = storage.getItem(key);
    const primary = decode(raw);
    const fallback = storage.getItem(backup);
    const previous = decode(fallback);
    if (primary === "newer" || previous === "newer") {
      block("A newer game version saved this progress. Saving disabled.");
    } else if (primary) {
      saved = primary;
      validPrimary = true;
    } else if (previous) {
      saved = previous;
      warning = "Recovered progress from backup.";
    } else if (raw !== null || fallback !== null) {
      block("Could not read progress. Saving disabled to protect your save.");
    }
  } catch {
    block("Storage unavailable. Progress cannot be saved.");
  }

  function checkAccess() {
    if (!blocked && storage.writable?.() === false)
      block("Saving locked by another tab. Close it and Reload to save here.");
  }
  checkAccess();
  function write(meta: Meta) {
    checkAccess();
    if (blocked) return;
    try {
      // Compare the entire envelope, including its revision, before replacing it.
      if (storage.getItem(key) !== raw) {
        block("Progress changed in another tab. Reload to continue saving.");
        return;
      }
      const next = { version, revision: (saved?.revision ?? 0) + 1, meta };
      const encoded = JSON.stringify(next);
      if (validPrimary && raw !== null) storage.setItem(backup, raw);
      storage.setItem(key, encoded);
      raw = encoded;
      validPrimary = true;
      saved = next;
      warning = "";
    } catch {
      warning = "Progress could not be saved. Check browser storage.";
    }
  }
  return { meta: saved?.meta, write, warning: () => warning };
}
