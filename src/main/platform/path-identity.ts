// Which paths name the same file. A Mac drive usually ignores letter case and
// the way an accent is written, but a drive can be set to tell case apart, so
// the drive is asked and not guessed from the platform. Windows keeps its own
// rule. Nothing is written to find out.

import fs from 'fs';
import path from 'path';

export type LetterCase = 'insensitive' | 'sensitive' | 'unknown';

export interface IdentityFs {
  /** The path as the drive spells it, links followed. Throws when missing. */
  realpath(p: string): string;
  /** The entry itself, links not followed. Throws when missing. */
  lstat(p: string): { dev: number; ino: number };
  /** The first name in a folder that `pick` accepts; null for none or a file. */
  findName(dir: string, pick: (name: string) => boolean): string | null;
}

export const realIdentityFs: IdentityFs = {
  realpath: (p) => fs.realpathSync.native(p),
  lstat: (p) => fs.lstatSync(p),
  findName: (dir, pick) => {
    let handle: fs.Dir;
    try {
      handle = fs.opendirSync(dir);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOTDIR') return null;
      throw err;
    }
    try {
      for (let entry = handle.readSync(); entry; entry = handle.readSync()) {
        if (pick(entry.name)) return entry.name;
      }
      return null;
    } finally {
      handle.closeSync();
    }
  },
};

const otherCase = (name: string) =>
  name.replace(/[a-z]/gi, (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()));

/** Does the drive find `name` under its other-case spelling too? */
function probe(dir: string, name: string, fsx: IdentityFs): LetterCase {
  const here = fsx.lstat(path.join(dir, name));
  try {
    const other = fsx.lstat(path.join(dir, otherCase(name)));
    return other.dev === here.dev && other.ino === here.ino ? 'insensitive' : 'sensitive';
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'ENOENT' ? 'sensitive' : 'unknown';
  }
}

/** Whether the drive that holds `existing` tells letter case apart. */
export function letterCaseOf(existing: string, fsx: IdentityFs = realIdentityFs): LetterCase {
  try {
    const { dev } = fsx.lstat(existing);
    // Only names on this drive can answer: a mount point is looked up on the drive above it.
    const onDrive = (p: string) => {
      try {
        return fsx.lstat(p).dev === dev;
      } catch {
        return false;
      }
    };
    for (let dir = existing; ; dir = path.dirname(dir)) {
      const name = fsx.findName(dir, (n) => /[a-z]/i.test(n) && onDrive(path.join(dir, n)));
      if (name) return probe(dir, name, fsx);
      if (path.dirname(dir) === dir || !onDrive(path.dirname(dir))) return 'unknown';
    }
  } catch {
    return 'unknown';
  }
}

export interface IdentityOptions {
  /** What two spellings are when the drive cannot be asked: the caller's safe side. */
  whenUnknown: 'same' | 'apart';
  platform?: NodeJS.Platform;
  fs?: IdentityFs;
}

/** A key that is equal for two paths exactly when they name the same file. */
export function pathIdentity(p: string, options: IdentityOptions): string {
  const platform = options.platform ?? process.platform;
  const full = path.resolve(p);
  if (platform === 'win32') return full.toLowerCase();
  if (platform !== 'darwin') return full;
  const fsx = options.fs ?? realIdentityFs;
  // The file, and maybe its folder, may not be there yet: spell what exists the drive's way.
  let existing = full;
  const rest: string[] = [];
  for (;;) {
    try {
      existing = fsx.realpath(existing);
      break;
    } catch {
      const parent = path.dirname(existing);
      if (parent === existing) break;
      rest.unshift(path.basename(existing));
      existing = parent;
    }
  }
  const spelled = path.join(existing, ...rest).normalize('NFC');
  const letters = letterCaseOf(existing, fsx);
  const same = letters === 'insensitive' || (letters === 'unknown' && options.whenUnknown === 'same');
  return same ? spelled.toLowerCase() : spelled;
}
