// Why a library folder cannot be read on a Mac (AC-009.7, AC-009.10): its drive
// is gone, or the Mac did not allow access. Without this the Assets screen shows
// such a folder as empty. Windows keeps its old behaviour.

import { opendirSync } from 'fs';
import path from 'path';

export type LibraryProblem = 'missing' | 'denied';

export const MISSING_FOLDER = "This folder can't be found. Connect its drive, then try again.";
export const DENIED_FOLDER = "This folder can't be opened. Check that you have permission to use it, then try again.";

export function libraryProblemOf(err: unknown): LibraryProblem | null {
  const code = (err as NodeJS.ErrnoException | null)?.code;
  if (code === 'EPERM' || code === 'EACCES') return 'denied';
  if (code === 'ENOENT' || code === 'ENOTDIR') return 'missing';
  return null;
}

/** Reads one entry: a folder the Mac protects can pass a plain look at it. */
function openFolder(folder: string): void {
  const dir = opendirSync(folder);
  try {
    dir.readSync();
  } finally {
    dir.closeSync();
  }
}

export function folderProblem(folder: string, open: (folder: string) => void = openFolder): LibraryProblem | null {
  try {
    open(folder);
    return null;
  } catch (err) {
    return libraryProblemOf(err);
  }
}

/** The message for listing `target`, when it is in the library and cannot be read. */
export function libraryListError(
  root: string,
  target: string,
  platform: NodeJS.Platform = process.platform,
  open?: (folder: string) => void,
): string | null {
  if (platform !== 'darwin') return null;
  const rel = path.relative(root, target);
  if (path.isAbsolute(rel) || rel === '..' || rel.startsWith(`..${path.sep}`)) return null;
  const problem = folderProblem(target, open);
  if (problem === null) return null;
  return problem === 'denied' ? DENIED_FOLDER : MISSING_FOLDER;
}
