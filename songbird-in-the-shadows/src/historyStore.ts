import type { HistoryStore, RunRecord } from "./history";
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

export function browserHistory(): HistoryStore {
  const db = database();
  return {
    async write(record, newRun) {
      const database = await db;
      return new Promise<void>((resolve, reject) => {
        const transaction = database.transaction("runs", "readwrite");
        transaction.onabort = () => reject(transaction.error);
        transaction.oncomplete = () => resolve();
        transaction.objectStore("runs").put(record);
        transaction.commit();
        if (!newRun) return;
        const cleanup = database
          .transaction("runs", "readwrite")
          .objectStore("runs");
        const keys = cleanup.getAllKeys();
        keys.onsuccess = () => {
          for (const key of keys.result.slice(0, -limit)) cleanup.delete(key);
        };
      });
    },
    async read() {
      const database = await db;
      return new Promise<RunRecord[]>((resolve, reject) => {
        const request = database
          .transaction("runs")
          .objectStore("runs")
          .getAll();
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
      });
    },
  };
}
