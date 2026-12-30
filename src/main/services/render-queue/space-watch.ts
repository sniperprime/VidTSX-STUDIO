// Did a drive run out of space while a job ran (AC-009.5)? Remotion does not
// always say so: with the temp drive full, its error can be about a closed pipe.
// And once the job ends its temp files go, so looking afterwards is too late.

import fs from 'fs';
import path from 'path';
import type { FreeSpaceReader } from './disk-guard';
import { readFreeSpace } from './free-space';

export const LOW_SPACE_BYTES = 100 * 1024 ** 2;
const MIN_GAP_MS = 750;

export interface SpaceWatch {
  /** Look again; cheap to call on every progress tick. */
  sample(): void;
  /** True once any look found a drive nearly without space. */
  ranOut(): boolean;
}

function existing(folder: string): string {
  let current = path.resolve(folder);
  while (!fs.existsSync(current) && path.dirname(current) !== current) current = path.dirname(current);
  return current;
}

export function watchFreeSpace(
  folders: readonly string[],
  read: FreeSpaceReader = readFreeSpace,
  now: () => number = Date.now,
): SpaceWatch {
  let low = false;
  let last = -Infinity;
  const look = () => {
    last = now();
    low = low || folders.some((folder) => {
      try {
        const free = read(existing(folder));
        return free !== null && free < LOW_SPACE_BYTES;
      } catch {
        return false; // A drive that cannot be read is not judged.
      }
    });
  };
  const sample = () => {
    if (now() - last >= MIN_GAP_MS) look();
  };
  look();
  return {
    sample,
    ranOut: () => {
      look(); // Always, however recent the last look was.
      return low;
    },
  };
}
