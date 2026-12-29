import { describe, expect, it } from 'vitest';
import { sleptAfterMs } from './sleep-gap';

describe('sleptAfterMs', () => {
  it('on macOS takes a check a minute late for sleep', () => {
    expect(sleptAfterMs('darwin')).toBe(60_000);
  });

  it('leaves Windows as it was', () => {
    expect(sleptAfterMs('win32')).toBeUndefined();
  });
});
