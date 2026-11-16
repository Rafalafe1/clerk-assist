// Per-browser conveniences (remembered name, filters). Storage can be missing or blocked; never required.

export const QUEUE_PREFS_KEY = "clerk-assist.queue.v1";
export const ACTOR_KEY = "clerk-assist.actor";

export function readStored<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v == null ? fallback : ({ ...fallback, ...(JSON.parse(v) as object) } as T);
  } catch {
    return fallback;
  }
}

export function writeStored(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable; the setting lasts until the page reloads */
  }
}
