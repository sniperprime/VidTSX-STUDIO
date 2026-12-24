import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyRenderBrowserCwd, type RenderBrowserCwdDeps } from './render-browser-location';

const USER_DATA = '/Users/x/Library/Application Support/VidTSX Studio';

function setup(over: Partial<RenderBrowserCwdDeps> = {}) {
  const calls: string[] = [];
  const deps: RenderBrowserCwdDeps = {
    platform: 'darwin',
    isPackaged: true,
    userData: USER_DATA,
    mkdir: (dir) => void calls.push(`mkdir ${dir}`),
    chdir: (dir) => void calls.push(`chdir ${dir}`),
    ...over,
  };
  return { calls, deps };
}

afterEach(() => vi.restoreAllMocks());

describe('applyRenderBrowserCwd', () => {
  it('makes the data folder, then moves to it, in the packaged Mac app', () => {
    const { calls, deps } = setup();
    expect(applyRenderBrowserCwd(deps)).toBe(true);
    expect(calls).toEqual([`mkdir ${USER_DATA}`, `chdir ${USER_DATA}`]);
  });

  it('leaves the working folder alone in development', () => {
    const { calls, deps } = setup({ isPackaged: false });
    expect(applyRenderBrowserCwd(deps)).toBe(false);
    expect(calls).toEqual([]);
  });

  it.each(['win32', 'linux'] as const)('leaves the working folder alone on %s', (platform) => {
    const { calls, deps } = setup({ platform });
    expect(applyRenderBrowserCwd(deps)).toBe(false);
    expect(calls).toEqual([]);
  });

  it.each(['mkdir', 'chdir'] as const)('logs a failing %s and lets the app open', (step) => {
    const failure = new Error('EACCES');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { deps } = setup({ [step]: () => { throw failure; } });
    expect(applyRenderBrowserCwd(deps)).toBe(false);
    expect(logged).toHaveBeenCalledWith(expect.stringContaining('Could not move'), failure);
  });
});
