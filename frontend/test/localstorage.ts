/* A minimal in-memory localStorage for the node test environment. The real
 * app only uses getItem/setItem/removeItem/clear; the shim keeps a Map and
 * installs itself on globalThis once per process (vitest reuses the process
 * across files in a run, so installing twice must not swap the store). */

export function installLocalStorage(): void {
  if (typeof globalThis.localStorage !== 'undefined') return;
  const store = new Map<string, string>();
  const shim: Storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size;
    },
  };
  (globalThis as { localStorage?: Storage }).localStorage = shim;
}

/** Drop everything a test wrote, so cases stay independent. */
export function clearLocalStorage(): void {
  installLocalStorage();
  globalThis.localStorage.clear();
}