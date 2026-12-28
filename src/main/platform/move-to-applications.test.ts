import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { offerMove, shouldOfferMove, type MoveDeps, type MoveOfferDeps } from './move-to-applications';

const base: MoveOfferDeps = { platform: 'darwin', isPackaged: true, inApplications: false, alreadyAsked: false };

describe('shouldOfferMove', () => {
  it('offers for a packaged Mac app outside Applications', () => {
    expect(shouldOfferMove(base)).toBe(true);
  });

  it.each<[string, Partial<MoveOfferDeps>]>([
    ['on Windows', { platform: 'win32' }],
    ['in development', { isPackaged: false }],
    ['already in Applications', { inApplications: true }],
    ['when asked before', { alreadyAsked: true }],
  ])('does not offer %s', (_name, change) => {
    expect(shouldOfferMove({ ...base, ...change })).toBe(false);
  });
});

function fakeDeps(change: Partial<MoveDeps> = {}) {
  const calls: string[] = [];
  const deps = {
    platform: 'darwin' as NodeJS.Platform,
    isPackaged: true,
    inApplications: vi.fn(() => false),
    alreadyAsked: vi.fn(() => false),
    markAsked: vi.fn(() => void calls.push('markAsked')),
    ask: vi.fn(async () => true),
    move: vi.fn(() => {
      calls.push('move');
      return true;
    }),
    tellFailed: vi.fn(async () => {}),
    logError: vi.fn(),
    ...change,
  };
  return { deps, calls };
}

describe('offerMove', () => {
  it('saves the answer before moving, then reports the move', async () => {
    const { deps, calls } = fakeDeps();
    await expect(offerMove(deps)).resolves.toBe(true);
    expect(calls).toEqual(['markAsked', 'move']);
  });

  it('remembers "Not now" and does not move', async () => {
    const { deps } = fakeDeps({ ask: vi.fn(async () => false) });
    await expect(offerMove(deps)).resolves.toBe(false);
    expect(deps.markAsked).toHaveBeenCalledOnce();
    expect(deps.move).not.toHaveBeenCalled();
  });

  it('does not ask a second time', async () => {
    const { deps } = fakeDeps({ alreadyAsked: vi.fn(() => true) });
    await expect(offerMove(deps)).resolves.toBe(false);
    expect(deps.ask).not.toHaveBeenCalled();
  });

  it('touches no Mac call on Windows', async () => {
    const { deps } = fakeDeps({ platform: 'win32' });
    await expect(offerMove(deps)).resolves.toBe(false);
    expect(deps.inApplications).not.toHaveBeenCalled();
    expect(deps.alreadyAsked).not.toHaveBeenCalled();
  });

  it('carries on when the user cancels the system prompt', async () => {
    const { deps } = fakeDeps({ move: vi.fn(() => false) });
    await expect(offerMove(deps)).resolves.toBe(false);
    expect(deps.tellFailed).not.toHaveBeenCalled();
  });

  it('logs a failed move and tells the user', async () => {
    const failure = new Error('copy failed');
    const { deps } = fakeDeps({
      move: vi.fn(() => {
        throw failure;
      }),
    });
    await expect(offerMove(deps)).resolves.toBe(false);
    expect(deps.logError).toHaveBeenCalledWith(expect.any(String), failure);
    expect(deps.tellFailed).toHaveBeenCalledOnce();
  });

  it('carries on without asking when the settings cannot be read', async () => {
    const { deps } = fakeDeps({
      alreadyAsked: vi.fn(() => {
        throw new Error('database locked');
      }),
    });
    await expect(offerMove(deps)).resolves.toBe(false);
    expect(deps.ask).not.toHaveBeenCalled();
    expect(deps.logError).toHaveBeenCalledOnce();
  });
});

describe('where startup offers the move', () => {
  // A move that works quits the app, and quitting saves these lists: offered
  // before they are read back, the saved queued jobs and downloads are emptied.
  it('comes after the download and job restores', () => {
    const source = readFileSync(path.resolve(__dirname, '../app-main.ts'), 'utf8');
    const offer = source.indexOf('await offerMoveToApplications()');
    for (const restore of ['await restoreDownloads()', 'await tsxJobEngine.restore()']) {
      expect(source.indexOf(restore)).toBeGreaterThan(-1);
      expect(offer).toBeGreaterThan(source.indexOf(restore));
    }
  });
});
