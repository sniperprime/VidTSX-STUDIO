import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync } from 'fs';
import os from 'os';
import path from 'path';
import { checkCommandFolder, isInside, NOT_ALLOWED } from './folder-match';

let root = '';
let allowed = '';
let other = '';
let link = '';

beforeAll(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'vidtsx-folders-'));
  allowed = path.join(root, 'Allowed');
  other = path.join(root, 'other');
  mkdirSync(path.join(allowed, 'sub'), { recursive: true });
  mkdirSync(other, { recursive: true });
  link = path.join(allowed, 'escape');
  // A junction inside the allowed folder that leads outside it.
  symlinkSync(other, link, 'junction');
});

afterAll(() => {
  unlinkSync(link); // Remove the junction itself first, never what it points at.
  rmSync(root, { recursive: true, force: true });
});

describe('checkCommandFolder', () => {
  it('allows a listed folder and folders below it, whatever the case or trailing slash', async () => {
    expect(await checkCommandFolder(allowed, [allowed])).toMatchObject({ ok: true });
    expect(await checkCommandFolder(path.join(allowed, 'sub'), [allowed + path.sep])).toMatchObject({ ok: true });
    if (process.platform === 'win32') {
      expect(await checkCommandFolder(allowed.toUpperCase(), [allowed.toLowerCase()])).toMatchObject({ ok: true });
    }
  });

  it('refuses a folder not on the list, and an empty list allows nothing', async () => {
    expect(await checkCommandFolder(other, [allowed])).toEqual({ ok: false, error: NOT_ALLOWED });
    expect(await checkCommandFolder(allowed, [])).toEqual({ ok: false, error: NOT_ALLOWED });
  });

  it('refuses any path that climbs with ..', async () => {
    expect(await checkCommandFolder(path.join(allowed, '..', 'other'), [allowed])).toEqual({ ok: false, error: NOT_ALLOWED });
    expect(await checkCommandFolder(`${allowed}\\sub\\..`, [allowed])).toEqual({ ok: false, error: NOT_ALLOWED });
    expect(await checkCommandFolder(`${allowed}/sub/../sub`, [allowed])).toEqual({ ok: false, error: NOT_ALLOWED });
  });

  it('follows junctions: one inside the list that leads outside is refused', async () => {
    expect(await checkCommandFolder(link, [allowed])).toEqual({ ok: false, error: NOT_ALLOWED });
  });

  it('a listed folder reached through a junction is matched by its real place', async () => {
    expect(await checkCommandFolder(other, [link])).toMatchObject({ ok: true });
  });

  it('refuses missing folders, files, relative and network paths', async () => {
    expect((await checkCommandFolder(path.join(allowed, 'nope'), [allowed])).ok).toBe(false);
    expect((await checkCommandFolder('relative\\dir', [allowed])).ok).toBe(false);
    expect((await checkCommandFolder('\\\\host\\share\\x', [allowed])).ok).toBe(false);
    expect((await checkCommandFolder(42, [allowed])).ok).toBe(false);
  });
});

// AC-009.4 on a Mac: letter case, accents, links, and a check that cannot be made.
describe('checkCommandFolder when the check is not sure', () => {
  const asWritten = (real: Record<string, string> = {}) => ({
    realpath: async (p: string) => real[p] ?? p,
    isDirectory: async () => true,
  });

  it('refuses a folder that differs only in case where the drive tells case apart', async () => {
    expect(await checkCommandFolder('/work/allowed', ['/work/Allowed'], asWritten(), 'darwin')).toEqual({ ok: false, error: NOT_ALLOWED });
  });

  it('refuses when the folder cannot be resolved, and allows nothing through a listed one that cannot', async () => {
    const denied = (bad: string) => ({
      ...asWritten(),
      realpath: async (p: string) => {
        if (p === bad) throw Object.assign(new Error('denied'), { code: 'EPERM' });
        return p;
      },
    });
    expect((await checkCommandFolder('/work/a', ['/work/a'], denied('/work/a'), 'darwin')).ok).toBe(false);
    expect((await checkCommandFolder('/work/a/b', ['/work/a'], denied('/work/a'), 'darwin')).ok).toBe(false);
  });

  it.runIf(process.platform === 'darwin')('refuses a link that leaves the list, asked for in another case', async () => {
    const got = await checkCommandFolder(path.join(root, 'ALLOWED', 'Escape'), [allowed]);
    expect(got.ok).toBe(false);
  });
});

describe('isInside', () => {
  it('compares without case on Windows and never matches a sibling with the same prefix', () => {
    expect(isInside('C:\\A\\b', 'c:\\a', 'win32')).toBe(true);
    expect(isInside('C:\\Ab', 'C:\\A', 'win32')).toBe(false);
    expect(isInside('/a/B', '/a/b', 'linux')).toBe(false);
  });
});
