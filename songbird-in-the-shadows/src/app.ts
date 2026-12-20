import {
  create,
  tickMs,
  type TargetingPriority,
  type Snapshot,
  type Stat,
} from "./sim";
export type { TargetingPriority, Snapshot, Stat };
export { targetingPriorities, range, totalWaves } from "./sim";

export function driver(seed: number, paused: boolean) {
  const game = create(seed);
  let previous = game.snapshot();
  let current = previous;
  let last: number | undefined;
  let elapsed = 0;
  let speed = 1;
  let catchingUp = false;
  const listeners = new Set<
    (events: ReturnType<typeof game.drainEvents>) => void
  >();
  function publish() {
    current = game.snapshot();
    const events = game.drainEvents();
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
    if (type === "speed") speed = speed === 1 ? 2 : 1;
    if (type === "catch-up") catchingUp = !catchingUp;
    return { sequence, type, paused, speed, catchingUp };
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
    frame,
    advance,
    snapshot: game.snapshot,
    subscribe(listener: Parameters<typeof listeners.add>[0]) {
      listeners.add(listener);
    },
    pause() {
      sampleClock();
      return catchingUp ? paused : present("pause").paused;
    },
    faster() {
      sampleClock();
      return catchingUp ? speed : present("speed").speed;
    },
    buy(stat: Stat) {
      play({ type: "buy", stat });
    },
    target(priority: TargetingPriority) {
      play({ type: "target", priority });
    },
    restart() {
      game.submit({ type: "restart" });
      publish();
      previous = current;
      last = undefined;
      elapsed = 0;
    },
  };
}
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
