// A caller-named output path never replaces anything (T124): a file already
// there, a job waiting or rendering into it, or another submit checking it at
// the same moment. A free path is claimed until its job is in the queue.
// Two spellings of one file count as one path (path-identity.ts).

import fs from 'fs/promises';
import { pathIdentity } from '../../platform/path-identity';
import type { DoorQueue } from './door-queue';

const claimed = new Set<string>();
// Synchronous on purpose: nothing may run between the check and the claim.
const key = (p: string) => pathIdentity(p, { whenUnknown: 'same' });

async function fileThere(full: string): Promise<boolean> {
  try {
    await fs.lstat(full);
    return true;
  } catch (err) {
    // Only "no such file" counts as free; anything else is not safe to write.
    return (err as NodeJS.ErrnoException).code !== 'ENOENT';
  }
}

/** A release function when `full` is free (now claimed), or null when taken. */
export async function claimOutputPath(full: string, queue: Pick<DoorQueue, 'outputsInUse'>): Promise<(() => void) | null> {
  const k = key(full);
  if (claimed.has(k) || queue.outputsInUse().some((p) => key(p) === k)) return null;
  claimed.add(k);
  if (await fileThere(full)) {
    claimed.delete(k);
    return null;
  }
  return () => claimed.delete(k);
}

export const OUTPUT_TAKEN = '"outputPath" names a file that already exists or another job is writing. Choose a new name, or leave "outputPath" out to get a free one.';
