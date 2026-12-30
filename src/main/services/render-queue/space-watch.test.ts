import os from 'os';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';
import { LOW_SPACE_BYTES, watchFreeSpace } from './space-watch';

const PLENTY = LOW_SPACE_BYTES * 10;
/** A clock that moves a second at every look. */
const clock = () => {
  let t = 0;
  return () => (t += 1000);
};

describe('watchFreeSpace', () => {
  it('remembers that a drive ran low, also after the space came back', () => {
    let free = PLENTY;
    const watch = watchFreeSpace([os.tmpdir()], () => free, clock());
    expect(watch.ranOut()).toBe(false);
    free = 1024;
    watch.sample();
    free = PLENTY;
    watch.sample();
    expect(watch.ranOut()).toBe(true);
  });

  it('looks at most once a second or so', () => {
    const read = vi.fn(() => PLENTY);
    const watch = watchFreeSpace([os.tmpdir()], read, () => 5000);
    watch.sample();
    watch.sample();
    watch.sample();
    expect(read).toHaveBeenCalledTimes(1);
    watch.ranOut();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('asks the nearest folder that exists, and counts an unreadable drive as fine', () => {
    const read = vi.fn((_folder: string): number | null => {
      throw new Error('no statfs');
    });
    const watch = watchFreeSpace([path.join(os.tmpdir(), 'not-made-yet', 'deeper')], read, clock());
    expect(watch.ranOut()).toBe(false);
    expect(read).toHaveBeenCalledWith(os.tmpdir());
  });
});
