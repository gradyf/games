import { seeder, next } from "./random";

export const tickMs = 50;
export const totalWaves = 20;
const groupSize = 8;
const groupIntervalSeconds = 7;
const shotsPerSecond = 2;
const waveSize = groupSize * 3;
export const range = 185;
type Enemy = {
  id: number;
  angle: number;
  distance: number;
  speed: number;
  hp: number;
  boss: boolean;
};
type Event = { tick: number } & (
  | { type: "spawn"; id: number; angle: number; speed: number }
  | { type: "shot" | "breach" | "kill"; id: number }
  | { type: "waveCleared"; wave: number }
  | { type: "won" | "lost" }
  | { type: "restart" | "rejected"; command: Stamped }
);
function initial(seed: number) {
  return {
    seed,
    random: seeder(seed, 1),
    tick: 0,
    phase: "running" as "running" | "won" | "lost",
    health: 100,
    wave: 1,
    waveStart: 1,
    spawned: 0,
    kills: 0,
    enemies: [] as Enemy[],
    cooldown: 0,
  };
}
export type Snapshot = ReturnType<typeof initial>;
type Command = { type: "restart" };
type Stamped = Command & { boundary: number; sequence: number };
type Save = {
  state: Snapshot;
  events: Event[];
  pending: Stamped[];
  sequence: number;
  seeds: ReturnType<typeof seeder>;
};
function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

export function create(seed: number) {
  return restore({
    state: initial(seed),
    events: [],
    pending: [],
    sequence: 0,
    seeds: seeder(seed, 2),
  });
}
export function restore(save: Save) {
  const { seeds, ...data } = copy(save);
  let { state, events, pending, sequence } = data;
  function apply(command: Stamped) {
    if (command.type !== "restart" || state.phase === "running") {
      events.push({ type: "rejected", tick: state.tick, command });
      return;
    }
    events.push({ type: "restart", tick: state.tick, command });
    state = initial(next(seeds) * 4294967296);
    sequence = 0;
  }
  function step() {
    const tick = ++state.tick;
    for (const command of pending) apply(command);
    pending = [];
    const enemies = state.enemies;
    const lastSpawnId = state.wave * waveSize;
    if (
      state.spawned < lastSpawnId &&
      (tick - state.waveStart) % ((groupIntervalSeconds * 1000) / tickMs) === 0
    ) {
      for (let sector = 0; sector < groupSize; sector++) {
        const angle = (sector + next(state.random)) * (360 / groupSize);
        const id = ++state.spawned;
        const boss =
          state.wave === totalWaves && tick === state.waveStart && sector === 0;
        const speed = boss ? 8 : 24 + Math.floor(next(state.random) * 19);
        enemies.push({
          id,
          angle,
          distance: 258,
          speed,
          boss,
          hp: boss ? 12 : 2,
        });
        events.push({ type: "spawn", tick, id, angle, speed });
      }
    }
    let target: Enemy | undefined;
    for (const enemy of enemies) {
      enemy.distance -= (enemy.speed * tickMs) / 1000;
      if (
        enemy.distance <= range &&
        (!target ||
          enemy.distance < target.distance ||
          (enemy.distance === target.distance && enemy.id < target.id))
      )
        target = enemy;
    }
    if (state.cooldown > 0) state.cooldown--;
    if (target && !state.cooldown) {
      state.cooldown = 1000 / (shotsPerSecond * tickMs);
      events.push({ type: "shot", tick, id: target.id });
      if (--target.hp === 0) {
        state.kills++;
        events.push({ type: "kill", tick, id: target.id });
      }
    }
    for (const enemy of enemies) {
      // Contact and shots land together. A killing shot cannot undo contact.
      if (enemy.distance <= 28) {
        enemy.hp = 0;
        state.health = Math.max(0, state.health - (enemy.boss ? 100 : 1));
        events.push({ type: "breach", tick, id: enemy.id });
        if (!state.health) break;
      }
    }
    state.enemies = enemies.filter((e) => e.hp);
    if (!state.health) state.phase = "lost";
    else if (state.spawned === lastSpawnId && !state.enemies.length) {
      events.push({ type: "waveCleared", wave: state.wave, tick });
      if (state.wave === totalWaves) state.phase = "won";
      else {
        state.wave++;
        state.waveStart = tick + 1;
      }
    }
    if (state.phase !== "running") events.push({ type: state.phase, tick });
  }
  return {
    advance(count: number, capturePrevious = false) {
      let previous: Snapshot | undefined;
      if (!Number.isSafeInteger(count) || count < 0)
        throw new RangeError("Expected whole ticks");
      let ticks = 0;
      while (ticks < count && state.phase === "running") {
        if (capturePrevious && ticks === count - 1) previous = copy(state);
        step();
        ticks++;
      }
      return {
        ticks,
        previous,
        reason: state.phase === "running" ? "budget" : "ended",
      };
    },
    submit(input: Command) {
      const command = { ...input, boundary: state.tick, sequence: sequence++ };
      if (state.phase === "running") pending.push(command);
      else apply(command);
    },
    serialise: (): Save => copy({ state, events, pending, sequence, seeds }),
    snapshot: () => copy(state),
    drainEvents() {
      const result = events;
      events = [];
      return result;
    },
  };
}
