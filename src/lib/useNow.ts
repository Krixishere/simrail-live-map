'use client';

import { useSyncExternalStore } from 'react';

/**
 * Wall-clock time that re-renders its users every `intervalMs`, for text such
 * as "standing for 7 min" that must tick between data polls. One shared timer
 * per interval, however many components read it.
 */
const stores = new Map<number, { now: number; subscribe: (cb: () => void) => () => void }>();

function storeFor(intervalMs: number) {
  let store = stores.get(intervalMs);
  if (store) return store;
  const listeners = new Set<() => void>();
  let timer = 0;
  const created = {
    now: Date.now(),
    subscribe(cb: () => void) {
      listeners.add(cb);
      if (listeners.size === 1) {
        // The stored time is stale after a quiet spell: refresh it and tell
        // the first subscriber, which rendered with the old value.
        created.now = Date.now();
        queueMicrotask(cb);
        timer = window.setInterval(() => {
          created.now = Date.now();
          listeners.forEach((l) => l());
        }, intervalMs);
      }
      return () => {
        listeners.delete(cb);
        if (listeners.size === 0) window.clearInterval(timer);
      };
    },
  };
  stores.set(intervalMs, created);
  store = created;
  return store;
}

export function useNow(intervalMs = 15_000): number {
  const store = storeFor(intervalMs);
  return useSyncExternalStore(
    store.subscribe,
    () => store.now,
    () => 0,
  );
}
