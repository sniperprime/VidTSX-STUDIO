import { describe, expect, it, vi } from 'vitest';
import { CHECK_FAILED, createCapabilityStore, featureGate } from './capability-store';
import { getCapabilities } from '../../main/platform/capabilities';
import type { AppGetCapabilitiesResponse } from '../ipc/types';

const mac: AppGetCapabilitiesResponse = {
  success: true,
  platform: 'darwin',
  arch: 'arm64',
  capabilities: getCapabilities({ platform: 'darwin', whisperInstalled: false }),
};
const retry = () => undefined;

describe('the capability store', () => {
  it('gives no reason and offers nothing while loading', () => {
    const store = createCapabilityStore(async () => mac);
    expect(featureGate(store.getState(), 'codexCli', retry)).toEqual({ available: false, reason: null });
  });

  it('reads once for callers who ask together, and tells its listeners', async () => {
    const read = vi.fn(async () => mac);
    const store = createCapabilityStore(read);
    const listener = vi.fn();
    store.subscribe(listener);
    await Promise.all([store.load(), store.load()]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalled();
    expect(featureGate(store.getState(), 'codexCli', retry)).toEqual({ available: true, reason: null });
    expect(featureGate(store.getState(), 'sdCli', retry)).toEqual({ available: false, reason: 'Not available on Mac yet.' });
  });

  it.each([
    ['answers a failure', async (): Promise<AppGetCapabilitiesResponse> => ({ success: false, error: 'x' })],
    ['rejects', async (): Promise<AppGetCapabilitiesResponse> => Promise.reject(new Error('no handler'))],
  ])('treats a feature as unavailable when the read %s, and reads again on retry', async (_name, failing) => {
    const read = vi.fn(failing);
    const store = createCapabilityStore(read);
    await store.load();
    const gate = featureGate(store.getState(), 'codexCli', retry);
    expect(gate).toMatchObject({ available: false, reason: CHECK_FAILED });
    expect(gate.retry).toBe(retry);

    read.mockImplementation(async () => mac);
    await store.load();
    expect(featureGate(store.getState(), 'codexCli', retry)).toEqual({ available: true, reason: null });
  });
});
