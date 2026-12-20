import type { driver, Control } from "./app";
import { tickMs, type Event, type Snapshot } from "./sim";

type App = ReturnType<typeof driver>;

type Entry =
  Event | Control | { type: "visibility"; tick: number; hidden: boolean };
const limit = 50;

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("songbird:history", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("runs", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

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
    initial: { ...summary(state), ...app.presentation() },
    summary: summary(state),
    events: [] as (Entry & { at: string })[],
    waves: [] as Extract<Event, { type: "waveCleared" }>[],
  };
}

export function runHistory(app: App, failed: () => void) {
  const db = database();
  const session = crypto.randomUUID();
  let run = start(app, session);
  let checkpoint = 0;
  function save(newRun = false) {
    const record = run;
    record.updatedAt = new Date().toISOString();
    checkpoint = record.summary.tick;
    void db
      .then((database) => {
        const transaction = database.transaction("runs", "readwrite");
        transaction.onabort = failed;
        const store = transaction.objectStore("runs");
        store.put(record);
        transaction.commit();
        if (!newRun) return;
        const cleanup = database
          .transaction("runs", "readwrite")
          .objectStore("runs");
        const keys = cleanup.getAllKeys();
        keys.onsuccess = () => {
          for (const key of keys.result.slice(0, -limit)) cleanup.delete(key);
        };
      })
      .catch(failed);
  }
  function append(event: Entry) {
    run.events.push({ ...event, at: new Date().toISOString() });
    if (event.type === "waveCleared") run.waves.push(event);
  }
  save(true);
  app.subscribe((events) => {
    for (const event of events) append(event);
    if (events.some((e) => e.type === "restart")) {
      save();
      run = start(app, session);
      save(true);
      return;
    }
    run.summary = summary(app.snapshot());
    if (
      run.summary.tick - checkpoint >= 100 ||
      events.some((e) =>
        ["purchase", "rejected", "waveCleared", "won", "lost"].includes(e.type),
      )
    )
      save();
  });
  app.onControl((control) => {
    append(control);
    run.summary = summary(app.snapshot());
    save();
  });
  document.addEventListener("visibilitychange", () => {
    append({
      type: "visibility",
      tick: app.snapshot().tick,
      hidden: document.hidden,
    });
    run.summary = summary(app.snapshot());
    save();
  });
  window.addEventListener("pagehide", () => {
    run.summary = summary(app.snapshot());
    save();
  });

  async function download() {
    run.summary = summary(app.snapshot());
    save();
    const database = await db;
    const request = database.transaction("runs").objectStore("runs").getAll();
    request.onerror = failed;
    request.onsuccess = () => {
      const data = JSON.stringify({
        version: 1,
        exportedAt: new Date().toISOString(),
        runs: request.result,
      });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(
        new Blob([data], { type: "application/json" }),
      );
      link.download = "songbird-runs-" + Date.now() + ".json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    };
  }
  return { download: () => download().catch(failed) };
}
