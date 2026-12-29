import { describe, expect, it, vi } from 'vitest';
import { createSleepBlocker, sleepBlockerDeps } from './sleep-blocker';

function fakeDeps() {
  let next = 0;
  return {
    start: vi.fn(() => ++next),
    stop: vi.fn(),
    onError: vi.fn(),
  };
}

describe('createSleepBlocker', () => {
  it('keeps one blocker for many keys and stops it when the last key goes', () => {
    const deps = fakeDeps();
    const blocker = createSleepBlocker(deps);
    blocker.acquire('a');
    blocker.acquire('b');
    blocker.release('a');
    expect(deps.start).toHaveBeenCalledTimes(1);
    expect(deps.stop).not.toHaveBeenCalled();
    blocker.release('b');
    expect(deps.stop).toHaveBeenCalledWith(1);
  });

  it('counts a key once, however often it is taken', () => {
    const deps = fakeDeps();
    const blocker = createSleepBlocker(deps);
    blocker.acquire('a');
    blocker.acquire('a');
    blocker.release('a');
    expect(deps.stop).toHaveBeenCalledTimes(1);
  });

  it('ignores a release of a key it does not hold', () => {
    const deps = fakeDeps();
    const blocker = createSleepBlocker(deps);
    blocker.release('never');
    blocker.acquire('a');
    blocker.release('never');
    expect(deps.stop).not.toHaveBeenCalled();
  });

  it('starts again after it stopped', () => {
    const deps = fakeDeps();
    const blocker = createSleepBlocker(deps);
    blocker.acquire('a');
    blocker.release('a');
    blocker.acquire('a');
    blocker.release('a');
    expect(deps.stop.mock.calls).toEqual([[1], [2]]);
  });

  it('never throws when the system refuses, and tries again at the next key', () => {
    const deps = fakeDeps();
    deps.start.mockImplementationOnce(() => {
      throw new Error('refused');
    });
    const blocker = createSleepBlocker(deps);
    expect(() => blocker.acquire('a')).not.toThrow();
    blocker.acquire('b');
    expect(deps.start).toHaveBeenCalledTimes(2);
    expect(deps.onError).toHaveBeenCalledTimes(1);
  });

  it('never throws when stopping fails', () => {
    const deps = fakeDeps();
    deps.stop.mockImplementation(() => {
      throw new Error('gone');
    });
    const blocker = createSleepBlocker(deps);
    blocker.acquire('a');
    expect(() => blocker.release('a')).not.toThrow();
    expect(deps.onError).toHaveBeenCalledTimes(1);
  });
});

describe('sleepBlockerDeps', () => {
  it('on macOS holds off app suspension', () => {
    const api = { start: vi.fn(() => 7), stop: vi.fn() };
    const deps = sleepBlockerDeps('darwin', api);
    expect(deps.start()).toBe(7);
    deps.stop(7);
    expect(api.start).toHaveBeenCalledWith('prevent-app-suspension');
    expect(api.stop).toHaveBeenCalledWith(7);
  });

  it('on Windows touches nothing', () => {
    const api = { start: vi.fn(() => 7), stop: vi.fn() };
    const deps = sleepBlockerDeps('win32', api);
    deps.stop(deps.start());
    expect(api.start).not.toHaveBeenCalled();
    expect(api.stop).not.toHaveBeenCalled();
  });
});
