// The renderer's one copy of main's capabilities answer: read once, shared by
// every card, so "Try again" on one updates them all. A failed read is not kept
// as an answer: the features count as unavailable until a later read works.

import type { AppGetCapabilitiesResponse, CapabilityId, Capability } from '../ipc/types';

export type CapabilityState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; capabilities: Record<CapabilityId, Capability> };

export interface FeatureGate {
  /** False while loading and after a failed read. */
  available: boolean;
  /** One sentence to show; null when available or still loading. */
  reason: string | null;
  /** Set only when the read failed. */
  retry?: () => void;
}

export const CHECK_FAILED = 'Could not check if this works on your computer.';

export interface CapabilityStore {
  getState: () => CapabilityState;
  subscribe: (listener: () => void) => () => void;
  /** Reads again; a read already running is shared. */
  load: () => Promise<void>;
}

export function createCapabilityStore(read: () => Promise<AppGetCapabilitiesResponse>): CapabilityStore {
  let state: CapabilityState = { status: 'loading' };
  let running: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const set = (next: CapabilityState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };

  const readOnce = async () => {
    set({ status: 'loading' });
    try {
      const res = await read();
      set(res.success ? { status: 'ready', capabilities: res.capabilities } : { status: 'error' });
    } catch {
      set({ status: 'error' });
    } finally {
      running = null;
    }
  };

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    load: () => (running ??= readOnce()),
  };
}

export function featureGate(state: CapabilityState, id: CapabilityId, retry: () => void): FeatureGate {
  if (state.status === 'loading') return { available: false, reason: null };
  if (state.status === 'error') return { available: false, reason: CHECK_FAILED, retry };
  const capability = state.capabilities[id];
  return capability.available
    ? { available: true, reason: null }
    : { available: false, reason: capability.reason ?? CHECK_FAILED };
}
