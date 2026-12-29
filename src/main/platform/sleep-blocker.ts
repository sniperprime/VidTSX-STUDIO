// Keeps the Mac from going to idle sleep while the app works. Each piece of work
// takes a key; one system blocker serves all keys and stops with the last one.
// Failing to hold off sleep never fails the work itself. Only macOS asks the
// system for this: Windows behaves as before.

export interface SleepBlockerDeps {
  start(): number;
  stop(id: number): void;
  onError?(error: unknown): void;
}

export interface SleepBlocker {
  acquire(key: string): void;
  release(key: string): void;
}

/** The part of Electron's powerSaveBlocker used here. */
export interface PowerSaveApi {
  start(type: 'prevent-app-suspension'): number;
  stop(id: number): void;
}

export function sleepBlockerDeps(platform: NodeJS.Platform, api: PowerSaveApi): SleepBlockerDeps {
  if (platform !== 'darwin') return { start: () => 0, stop: () => undefined };
  return { start: () => api.start('prevent-app-suspension'), stop: (id) => api.stop(id) };
}

export function createSleepBlocker(deps: SleepBlockerDeps): SleepBlocker {
  const keys = new Set<string>();
  let id: number | null = null;
  return {
    acquire(key) {
      keys.add(key);
      if (id !== null) return;
      try {
        id = deps.start();
      } catch (err) {
        deps.onError?.(err);
      }
    },
    release(key) {
      if (!keys.delete(key) || keys.size > 0 || id === null) return;
      const held = id;
      id = null;
      try {
        deps.stop(held);
      } catch (err) {
        deps.onError?.(err);
      }
    },
  };
}
