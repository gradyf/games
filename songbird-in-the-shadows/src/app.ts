import { create, tickMs, type Snapshot } from "./sim";
export type { Snapshot };
export { range } from "./sim";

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
  function read() {
    current = game.snapshot();
    const events = game.drainEvents();
    if (events.length)
      for (const listener of listeners) listener(structuredClone(events));
  }
  function advance(ticks: number) {
    if (!Number.isSafeInteger(ticks) || ticks < 0)
      throw new RangeError("Expected whole ticks");
    if (!ticks) return;
    if (ticks > 1) game.advance(ticks - 1);
    previous = game.snapshot();
    game.advance(1);
    read();
  }
  function frame() {
    const now = performance.now();
    if (
      !catchingUp &&
      last !== undefined &&
      !paused &&
      current.phase === "running"
    )
      elapsed += (now - last) * speed;
    last = now;
    const ticks = Math.min(100, Math.floor(elapsed / tickMs));
    if (!paused && ticks) {
      advance(ticks);
      elapsed -= ticks * tickMs;
    }
    if (current.phase !== "running") elapsed = 0;
    catchingUp = elapsed >= tickMs;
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
      frame();
      if (!catchingUp) paused = !paused;
      return paused;
    },
    faster() {
      frame();
      if (!catchingUp) speed = (speed % 4) + 1;
      return speed;
    },
    restart() {
      game.submit({ type: "restart" });
      read();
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
