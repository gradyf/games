import type { driver, Control } from "./app";
import { tickMs, type Event, type Snapshot } from "./sim";

type App = ReturnType<typeof driver>;

type Status = { saved?: boolean; saveWarning?: string };
type Entry =
  Event | Control | { type: "visibility"; tick: number; hidden: boolean };
function summary({
  tick,
  phase,
  wave,
  health,
  kills,
  gold,
  earned,
  meta,
  shop,
  spawned,
  cards,
  potions,
}: Snapshot) {
  return {
    tick,
    phase,
    wave,
    health,
    kills,
    gold,
    earned,
    meta,
    shop,
    spawned,
    cards,
    potions,
  };
}

function start(app: App, session: string) {
  const state = app.snapshot();
  const startedAt = new Date().toISOString();
  return {
    id: startedAt + "-" + crypto.randomUUID(),
    startedAt,
    session,
    build: import.meta.env.VITE_BUILD_ID,
    updatedAt: startedAt,
    version: 1,
    tickMs,
    seed: state.seed,
    tier: state.tier ?? 1,
    initial: { ...summary(state), ...app.presentation() },
    summary: summary(state),
    events: [] as (Entry & Status & { at: string })[],
    waves: [] as (Extract<Event, { type: "waveCleared" }> & Status)[],
  };
}

export type RunRecord = ReturnType<typeof start>;
export type HistoryStore = {
  write: (record: RunRecord, newRun: boolean) => Promise<void>;
  read: () => Promise<RunRecord[]>;
};
export function runHistory(app: App, store: HistoryStore, failed: () => void) {
  const session = crypto.randomUUID();
  let run = start(app, session);
  let checkpoint = 0;
  function save(newRun = false) {
    const record = run;
    record.updatedAt = new Date().toISOString();
    checkpoint = record.summary.tick;
    store.write(record, newRun).catch(failed);
  }
  function append(event: Entry) {
    const status: Status = {};
    if (
      event.type === "waveCleared" ||
      (event.type === "purchase" &&
        !["buy", "buyPotion"].includes(event.command.type))
    ) {
      status.saved = !app.saveWarning();
      if (!status.saved) status.saveWarning = app.saveWarning();
    }
    run.events.push({ ...event, ...status, at: new Date().toISOString() });
    if (event.type === "waveCleared") run.waves.push({ ...event, ...status });
  }
  function checkpointNow() {
    run.summary = summary(app.snapshot());
    save();
  }
  save(true);
  app.subscribe((events) => {
    // Skip repeated unavailable actions. The ordered rules reproduce them.
    const logged = events.filter((e) => !(e.type === "rejected" && "row" in e));
    if (!logged.length) return;
    for (const event of logged) append(event);
    if (logged.some((e) => e.type === "restart")) {
      save();
      run = start(app, session);
      save(true);
      return;
    }
    run.summary = summary(app.snapshot());
    if (
      run.summary.tick - checkpoint >= 100 ||
      logged.some((e) =>
        [
          "directivesChanged",
          "purchase",
          "rejected",
          "waveCleared",
          "picked",
          "won",
          "lost",
        ].includes(e.type),
      )
    )
      save();
  });
  app.onControl((control) => {
    append(control);
    checkpointNow();
  });
  document.addEventListener("visibilitychange", () => {
    append({
      type: "visibility",
      tick: app.snapshot().tick,
      hidden: document.hidden,
    });
    checkpointNow();
  });
  window.addEventListener("pagehide", () => {
    checkpointNow();
  });

  return {
    download() {
      checkpointNow();
      return downloadHistory(store).catch(failed);
    },
  };
}
export async function downloadHistory(store: HistoryStore) {
  const runs = await store.read();
  const data = JSON.stringify({
    version: 1,
    exportedAt: new Date().toISOString(),
    runs,
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([data], { type: "application/json" }),
  );
  link.download = "songbird-runs-" + Date.now() + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
