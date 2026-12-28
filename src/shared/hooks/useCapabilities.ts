import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { createCapabilityStore, featureGate, type FeatureGate } from '../capabilities/capability-store';
import type { CapabilityId } from '../ipc/types';

const store = createCapabilityStore(() => window.api.appGetCapabilities());

/** Whether one feature can work here, why not, and a retry when that is unknown. */
export function useCapability(id: CapabilityId): FeatureGate {
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const retry = useCallback(() => void store.load(), []);

  // The first card reads; a card shown after a failed read tries once more.
  useEffect(() => {
    if (store.getState().status !== 'ready') void store.load();
  }, []);

  return useMemo(() => featureGate(state, id, retry), [state, id, retry]);
}
