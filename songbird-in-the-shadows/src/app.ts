import { openProgress, type ProgressStorage } from "./progress";
import type { Directive, PermanentStat } from "./sim";
export {
  type Directive,
  type Action,
  type Condition,
  available,
  milestones,
  type System,
  baseHp,
  essenceThroughWave,
  permanentStats,
  upgradePrice,
  upgradeStep,
} from "./sim";
import {
  validDirectives,
  totalWaves,
  create,
  tickMs,
  type TargetingPriority,
  type Snapshot,
  type Stat,
  type CardId,
} from "./sim";
export { cards, cardIds, heals, type CardId } from "./sim";
export { causes, heldTraits, traits, type TraitId } from "./sim";
export type { TargetingPriority, Snapshot, Stat };
export { targetingPriorities, range, totalWaves, tickMs, potion } from "./sim";

export type Control = {
  type: "pause" | "speed" | "catch-up";
  tick: number;
  sequence: number;
  paused: boolean;
  speed: number;
  catchingUp: boolean;
};
export function driver(
  seed: number,
  paused: boolean,
  storage: ProgressStorage,
) {
  return startDriver(seed, paused, openProgress(storage), 1);
}
export function startDriver(
  seed: number,
  paused: boolean,
  progress: ReturnType<typeof openProgress>,
  tier: number,
) {
  const game = create(seed, progress.meta, tier);
  let previous = game.snapshot();
  let current = previous;
  let last: number | undefined;
  let elapsed = 0;
  let speed = 1;
  let catchingUp = false;
  const controls = new Set<(control: Control) => void>();
  const listeners = new Set<
    (events: ReturnType<typeof game.drainEvents>) => void
  >();
  function publish() {
    const before = current.meta.essence;
    current = game.snapshot();
    const events = game.drainEvents();
    if (current.meta.essence !== before)
      progress.write(game.serialise().state.meta);
    if (events.length)
      for (const listener of listeners) listener(structuredClone(events));
  }
  function advance(ticks: number) {
    const result = game.advance(ticks, true);
    previous = result.previous ?? current;
    publish();
    return result.ticks;
  }
  function sampleClock() {
    const now = performance.now();
    if (last !== undefined && !paused && current.phase === "running")
      elapsed += (now - last) * speed;
    last = now;
  }
  let presentationSequence = 0;
  function present(type: "pause" | "speed" | "catch-up") {
    const sequence = presentationSequence++;
    if (type === "pause") paused = !paused;
    if (type === "speed")
      speed = speed < (current.meta.maxSpeed ?? 1) ? speed + 1 : 1;
    if (type === "catch-up") catchingUp = !catchingUp;
    const control = {
      sequence,
      type,
      paused,
      speed,
      catchingUp,
      tick: current.tick,
    };
    for (const listen of controls) listen(control);
    return control;
  }
  // Resolve ticks due before a click, including time spent hidden.
  function play(command: Parameters<typeof game.submit>[0]) {
    if (!catchingUp && !frame().catchingUp) game.submit(command);
  }
  function frame() {
    sampleClock();
    const ticks = Math.min(100, Math.floor(elapsed / tickMs));
    if (ticks) elapsed -= advance(ticks) * tickMs;
    if (current.phase !== "running") elapsed = 0;
    if (catchingUp !== elapsed >= tickMs) present("catch-up");
    return {
      previous,
      current,
      catchingUp,
      alpha:
        paused || current.phase !== "running" ? 1 : (elapsed % tickMs) / tickMs,
    };
  }
  return {
    presentation: () => ({ speed, paused, catchingUp }),
    frame,
    advance,
    snapshot: game.snapshot,
    onControl(listener: (control: Control) => void) {
      controls.add(listener);
    },
    subscribe(listener: Parameters<typeof listeners.add>[0]) {
      listeners.add(listener);
    },
    pause() {
      sampleClock();
      return catchingUp ? paused : present("pause").paused;
    },
    faster() {
      sampleClock();
      return catchingUp || !current.meta.maxSpeed
        ? speed
        : present("speed").speed;
    },
    cast(card: CardId) {
      play({ type: "cast", card });
    },
    autoCast(card: CardId, on: boolean) {
      play({ type: "autoCast", card, on });
    },
    buy(stat: Stat) {
      play({ type: "buy", stat });
    },
    buyPotion() {
      play({ type: "buyPotion" });
    },
    usePotion() {
      play({ type: "usePotion" });
    },
    useConsumable(card: CardId) {
      play({ type: "useConsumable", card });
    },
    target(priority: TargetingPriority) {
      play({ type: "target", priority });
    },
    // Edits are durable even while paused. Combat sees them at the usual
    // command boundary, after any time owed before Save was clicked.
    setDirectives(directives: Directive[]) {
      if (
        catchingUp ||
        frame().catchingUp ||
        !current.meta.directives ||
        !validDirectives(directives, totalWaves)
      )
        return false;
      game.submit({ type: "setDirectives", directives });
      progress.write({
        ...game.serialise().state.meta,
        directives: structuredClone(directives),
      });
      publish();
      return true;
    },
    saveWarning: progress.warning,
    upgrade(stat: PermanentStat) {
      game.submit({ type: "upgrade", stat });
      publish();
    },
    pick(card: CardId) {
      game.submit({ type: "pick", card });
      publish();
    },
    buyCard(card: CardId) {
      game.submit({ type: "buyCard", card });
      publish();
    },
    restart(tier = current.tier) {
      game.submit({ type: "restart", tier });
      publish();
      previous = current;
      last = undefined;
      elapsed = 0;
    },
  };
}
// No purchases: lose the first Run, win the next.
export const testSeed = 6;
export function observe(app: ReturnType<typeof driver>) {
  const events: ReturnType<ReturnType<typeof create>["drainEvents"]> = [];
  app.subscribe((batch) => events.push(...batch));
  return {
    advance: app.advance,
    snapshot: app.snapshot,
    drainEvents: () => events.splice(0),
  };
}
declare global {
  interface Window {
    songbird: ReturnType<typeof observe>;
  }
}
