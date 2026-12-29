import { describe, expect, it, vi } from 'vitest';
import { createSleepBlocker } from '../platform/sleep-blocker';
import { createKeepAwake } from './keep-awake';

vi.mock('electron', () => ({ powerSaveBlocker: { start: vi.fn(), stop: vi.fn() } }));

function setup() {
  let held = false;
  const awake = createKeepAwake(
    createSleepBlocker({
      start: () => {
        held = true;
        return 1;
      },
      stop: () => {
        held = false;
      },
    }),
  );
  return { awake, held: () => held };
}

describe('createKeepAwake: renders', () => {
  it('holds while a render runs and lets go when it ends', () => {
    const { awake, held } = setup();
    awake.renderStarted('a');
    expect(held()).toBe(true);
    awake.renderEnded('a');
    expect(held()).toBe(false);
  });

  it('lets go while the only render is paused, and holds again on resume', () => {
    const { awake, held } = setup();
    awake.renderStarted('a');
    awake.renderHeld('a', true);
    expect(held()).toBe(false);
    awake.renderHeld('a', false);
    expect(held()).toBe(true);
  });

  it('keeps holding when another render still runs', () => {
    const { awake, held } = setup();
    awake.renderStarted('a');
    awake.renderStarted('b');
    awake.renderHeld('a', true);
    expect(held()).toBe(true);
  });

  it('does not take hold again for a resume that arrives after the render ended', () => {
    const { awake, held } = setup();
    awake.renderStarted('a');
    awake.renderHeld('a', true);
    awake.renderEnded('a');
    awake.renderHeld('a', false);
    expect(held()).toBe(false);
  });
});

describe('createKeepAwake: downloads', () => {
  it.each(['queued', 'downloading', 'verifying', 'extracting'] as const)('holds while a download is %s', (status) => {
    const { awake, held } = setup();
    awake.download({ id: 'm', status });
    expect(held()).toBe(true);
  });

  it.each(['paused', 'completed', 'failed', 'cancelled'] as const)('lets go when a download is %s', (status) => {
    const { awake, held } = setup();
    awake.download({ id: 'm', status: 'downloading' });
    awake.download({ id: 'm', status });
    expect(held()).toBe(false);
  });
});
