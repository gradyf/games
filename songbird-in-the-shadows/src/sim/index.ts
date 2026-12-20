import { seeder, next } from "./random";

export const tickMs = 50;
export const totalWaves = 20;
const groupSize = 8;
const groupIntervalSeconds = 7;
const waveSize = groupSize * 3;
export const range = 185;
export const priorities = ["nearest", "strongest", "fastest"] as const;
export type Priority = (typeof priorities)[number];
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
  | {
      type: "restart" | "purchase" | "targeted" | "rejected";
      command: Stamped;
    }
);
function initial(seed: number, targeting: Priority = "nearest") {
  return {
    seed,
    targeting,
    random: seeder(seed, 1),
    tick: 0,
    phase: "running" as "running" | "won" | "lost",
    health: 100,
    wave: 1,
    waveStart: 1,
    spawned: 0,
    kills: 0,
    gold: 0,
    healingProgress: 0,
    shop: {
      maxHealth: { value: 100, step: 10, price: 3 },
      regeneration: { value: 0, step: 0.2, price: 3 },
      damage: { value: 1, step: 1, price: 3 },
      range: { value: range, step: 10, price: 3 },
      attackSpeed: { value: 2, step: 0.25, price: 3 },
    },
    enemies: [] as Enemy[],
    cooldown: 0,
  };
}
export type Snapshot = ReturnType<typeof initial>;
export type Stat = keyof Snapshot["shop"];
type Command =
  | { type: "restart" }
  | { type: "buy"; stat: Stat }
  | { type: "target"; priority: Priority };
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
    if (
      command.type === "buy" &&
      state.phase === "running" &&
      Object.hasOwn(state.shop, command.stat)
    ) {
      const offer = state.shop[command.stat];
      if (state.gold >= offer.price) {
        state.gold -= offer.price;
        offer.value += offer.step;
        offer.price *= 2;
        if (command.stat === "maxHealth") state.health += offer.step;
        events.push({ type: "purchase", tick: state.tick, command });
        return;
      }
    }
    if (
      command.type === "target" &&
      state.phase === "running" &&
      priorities.includes(command.priority)
    ) {
      state.targeting = command.priority;
      events.push({ type: "targeted", tick: state.tick, command });
      return;
    }
    if (command.type !== "restart" || state.phase === "running") {
      events.push({ type: "rejected", tick: state.tick, command });
      return;
    }
    events.push({ type: "restart", tick: state.tick, command });
    // Targeting Priority is the player's setting, so it carries into the next Run.
    state = initial(next(seeds) * 4294967296, state.targeting);
    sequence = 0;
  }
  function step() {
    const tick = ++state.tick;
    for (const command of pending) apply(command);
    pending = [];
    const { maxHealth, regeneration } = state.shop;
    // Accumulate thousandths of a health point, keeping the remainder.
    state.healingProgress += Math.round(regeneration.value * tickMs);
    if (state.healingProgress >= 1000) {
      state.health = Math.min(maxHealth.value, state.health + 1);
      state.healingProgress -= 1000;
    }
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
    // Higher is preferred; ties fall to the nearer Enemy, then the lower id.
    const preference = {
      nearest: () => 0,
      strongest: (e: Enemy) => e.hp,
      fastest: (e: Enemy) => e.speed,
    }[state.targeting];
    let target: Enemy | undefined;
    for (const enemy of enemies) {
      enemy.distance -= (enemy.speed * tickMs) / 1000;
      if (enemy.distance > state.shop.range.value) continue;
      const lead = target ? preference(enemy) - preference(target) : 1;
      if (
        !target ||
        lead > 0 ||
        (lead === 0 &&
          (enemy.distance < target.distance ||
            (enemy.distance === target.distance && enemy.id < target.id)))
      )
        target = enemy;
    }
    // Carry fractional shot progress while firing, without banking idle time.
    if (state.cooldown > 0)
      state.cooldown -= state.shop.attackSpeed.value * tickMs;
    if (!target && state.cooldown < 0) state.cooldown = 0;
    if (target && state.cooldown <= 0) {
      state.cooldown += 1000;
      events.push({ type: "shot", tick, id: target.id });
      target.hp -= state.shop.damage.value;
      if (target.hp <= 0) {
        state.kills++;
        state.gold++;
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
    state.enemies = enemies.filter((e) => e.hp > 0);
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
