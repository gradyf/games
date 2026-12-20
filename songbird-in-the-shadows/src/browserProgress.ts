import type { ProgressStorage } from "./progress";

// Keep Wave rewards synchronous, including the last write before a reload.
export async function browserProgress(): Promise<ProgressStorage> {
  let writable = true;
  if (navigator.locks) {
    await new Promise<void>((ready) => {
      void navigator.locks
        .request("songbird:progress", { ifAvailable: true }, (lock) => {
          writable = !!lock;
          ready();
          if (lock)
            return new Promise<void>((release) => {
              window.addEventListener(
                "pagehide",
                () => {
                  writable = false;
                  release();
                },
                { once: true },
              );
            });
        })
        .catch(() => {
          writable = false;
          ready();
        });
    });
  }
  return {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
    writable: () => writable,
  };
}
