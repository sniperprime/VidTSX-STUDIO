// A render that fills the drive (AC-009.5): how that failure is recognised, and
// how its half-written output goes. Only a file the job made or wrote over is
// removed; one it never touched stays.

import fs from 'fs/promises';

export const DISK_FULL_MESSAGE = 'Not enough free disk space. Free some space and try again.';

/** Node says ENOSPC; ffmpeg, inside Remotion's error, only says the words. */
export function isDiskFull(error: string | undefined): boolean {
  return /\bENOSPC\b|no space left on device/i.test(error ?? '');
}

/** The output path as it was before the job. */
export type OutputMark =
  | { kind: 'none' }
  | { kind: 'file'; ino: number; size: number; mtimeMs: number }
  | { kind: 'unsure' };

export async function markOutput(outputPath: string): Promise<OutputMark> {
  try {
    const { ino, size, mtimeMs } = await fs.stat(outputPath);
    return { kind: 'file', ino, size, mtimeMs };
  } catch (err) {
    return { kind: (err as NodeJS.ErrnoException).code === 'ENOENT' ? 'none' : 'unsure' };
  }
}

/** True when a half-written file was removed. Throws when it cannot be. */
export async function removePartialOutput(outputPath: string, before: OutputMark): Promise<boolean> {
  if (before.kind === 'unsure') return false;
  const now = await markOutput(outputPath);
  if (now.kind !== 'file') return false;
  const untouched =
    before.kind === 'file' && before.ino === now.ino && before.size === now.size && before.mtimeMs === now.mtimeMs;
  if (untouched) return false;
  await fs.rm(outputPath, { force: true });
  return true;
}
