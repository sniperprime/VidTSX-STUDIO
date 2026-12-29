import path from 'path';
import { describe, expect, it } from 'vitest';
import { letterCaseOf, pathIdentity, type IdentityFs } from './path-identity';

const missing = () => Object.assign(new Error('missing'), { code: 'ENOENT' });

/** A drive with the given entries, one device number, telling case apart or not. */
function drive(entries: string[], opts: { folds: boolean; mounts?: Record<string, number>; denied?: boolean }): IdentityFs {
  const all = ['/', ...entries];
  const find = (p: string) => all.findIndex((e) => (opts.folds ? e.toLowerCase() === p.toLowerCase() : e === p));
  const dev = (p: string) => {
    const mount = Object.keys(opts.mounts ?? {}).find((m) => p === m || p.startsWith(`${m}/`));
    return mount ? opts.mounts![mount] : 1;
  };
  return {
    realpath: (p) => {
      const at = find(p);
      if (at < 0) throw missing();
      return all[at];
    },
    lstat: (p) => {
      const at = find(p);
      if (at < 0) throw missing();
      return { dev: dev(all[at]), ino: at + 1 };
    },
    findName: (dir, pick) => {
      if (opts.denied) throw Object.assign(new Error('denied'), { code: 'EPERM' });
      return all.filter((e) => e !== '/' && path.posix.dirname(e) === dir).map((e) => path.posix.basename(e)).find(pick) ?? null;
    },
  };
}

const tree = ['/Users', '/Users/me', '/Users/me/Movies', '/Users/me/Movies/old.mp4'];
const key = (p: string, fsx: IdentityFs, whenUnknown: 'same' | 'apart' = 'same') =>
  pathIdentity(p, { platform: 'darwin', fs: fsx, whenUnknown });

describe.runIf(path.sep === '/')('pathIdentity on a Mac', () => {
  it('is one name for two cases on a drive that ignores case', () => {
    const fsx = drive(tree, { folds: true });
    expect(letterCaseOf('/Users/me/Movies', fsx)).toBe('insensitive');
    expect(key('/Users/me/Movies/Video.mp4', fsx)).toBe(key('/users/ME/movies/video.mp4', fsx));
  });

  it('keeps two cases apart on a drive that tells them apart', () => {
    const fsx = drive(tree, { folds: false });
    expect(letterCaseOf('/Users/me/Movies', fsx)).toBe('sensitive');
    expect(key('/Users/me/Movies/Video.mp4', fsx)).not.toBe(key('/Users/me/Movies/video.mp4', fsx));
  });

  it('asks above an empty folder, and not across to another drive', () => {
    const empty = drive(['/Users', '/Users/me', '/Users/me/Empty'], { folds: true });
    expect(letterCaseOf('/Users/me/Empty', empty)).toBe('insensitive');
    const stick = drive(['/Volumes', '/Volumes/USB'], { folds: true, mounts: { '/Volumes/USB': 2 } });
    expect(letterCaseOf('/Volumes/USB', stick)).toBe('unknown');
  });

  it('uses the caller\'s choice when the drive cannot be asked', () => {
    const fsx = drive(tree, { folds: false, denied: true });
    expect(letterCaseOf('/Users/me/Movies', fsx)).toBe('unknown');
    expect(key('/Users/me/Movies/A.mp4', fsx, 'same')).toBe(key('/Users/me/Movies/a.mp4', fsx, 'same'));
    expect(key('/Users/me/Movies/A.mp4', fsx, 'apart')).not.toBe(key('/Users/me/Movies/a.mp4', fsx, 'apart'));
  });

  it('takes both ways of writing an accent as one name', () => {
    const fsx = drive(tree, { folds: false });
    expect(key('/Users/me/Movies/Cafe\u0301.mp4', fsx)).toBe(key('/Users/me/Movies/Caf\u00e9.mp4', fsx));
  });
});

describe('pathIdentity elsewhere', () => {
  const none = drive([], { folds: false, denied: true });

  it('ignores case on Windows without asking the drive', () => {
    const win = (p: string) => pathIdentity(p, { platform: 'win32', fs: none, whenUnknown: 'apart' });
    expect(win('/Out/Video.mp4')).toBe(path.resolve('/Out/Video.mp4').toLowerCase());
    expect(win('/Out/Video.mp4')).toBe(win('/out/video.mp4'));
  });

  it('keeps the path as written on any other platform', () => {
    expect(pathIdentity('/Out/Video.mp4', { platform: 'linux', fs: none, whenUnknown: 'same' })).toBe(path.resolve('/Out/Video.mp4'));
  });
});
