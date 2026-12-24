import { describe, expect, it } from 'vitest';
import { resolveProgram } from '../services/own-command/resolve-program';
import { augmentToolPath } from './tool-path';

const FINDER_PATH = '/usr/bin:/bin:/usr/sbin:/sbin';
const HOME = '/Users/x';
const FULL = `${FINDER_PATH}:/opt/homebrew/bin:/usr/local/bin:/Users/x/.npm-global/bin`;

describe('augmentToolPath', () => {
  it('adds the Homebrew and npm folders after the ones Finder gives', () => {
    expect(augmentToolPath({ PATH: FINDER_PATH }, 'darwin', HOME)).toBe(FULL);
  });

  it('keeps the order of a PATH that already has some of them, without duplicates', () => {
    expect(augmentToolPath({ PATH: '/opt/homebrew/bin:/usr/bin' }, 'darwin', HOME)).toBe(
      '/opt/homebrew/bin:/usr/bin:/usr/local/bin:/Users/x/.npm-global/bin',
    );
    expect(augmentToolPath({ PATH: FULL }, 'darwin', HOME)).toBe(FULL);
  });

  // An empty part of PATH means the working folder, which must never be searched.
  it.each([{}, { PATH: '' }])('falls back to the system folders when PATH is missing (%j)', (env) => {
    expect(augmentToolPath(env, 'darwin', HOME)).toBe(FULL);
  });

  it('leaves PATH unchanged on win32 and linux', () => {
    expect(augmentToolPath({ PATH: 'C:\\Windows;C:\\Tools' }, 'win32', 'C:\\Users\\x')).toBe('C:\\Windows;C:\\Tools');
    expect(augmentToolPath({ PATH: '/usr/bin' }, 'linux', '/home/x')).toBe('/usr/bin');
  });

  it('lets the user\'s own command find a Homebrew program', async () => {
    const fsx = { isFile: async (p: string) => p === '/opt/homebrew/bin/node' };
    expect(await resolveProgram('node', '/work', { PATH: FINDER_PATH }, fsx, 'darwin')).toMatchObject({ ok: false });
    const env = { PATH: augmentToolPath({ PATH: FINDER_PATH }, 'darwin', HOME) };
    expect(await resolveProgram('node', '/work', env, fsx, 'darwin')).toEqual({ ok: true, file: '/opt/homebrew/bin/node' });
  });
});
