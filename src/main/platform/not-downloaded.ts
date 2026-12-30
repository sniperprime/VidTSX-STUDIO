// Is a file only listed on this Mac, its bytes still in iCloud (AC-009.9)? The
// system marks such a file "dataless"; Node cannot read the mark, so Apple's
// `stat` does. Asking never downloads anything.

import { execFile } from 'child_process';
import fs from 'fs/promises';
import { promisify } from 'util';

/** `SF_DATALESS` in the macOS SDK's sys/stat.h. */
const SF_DATALESS = 0x40000000;

export interface DownloadProbe {
  stat(file: string): Promise<{ size: number; blocks: number }>;
  /** The file's BSD flags. */
  flags(file: string): Promise<number>;
}

const realProbe: DownloadProbe = {
  stat: (file) => fs.stat(file),
  flags: async (file) => Number((await promisify(execFile)('/usr/bin/stat', ['-f', '%f', file])).stdout.trim()),
};

export async function isNotDownloaded(
  file: string,
  platform: NodeJS.Platform = process.platform,
  probe: DownloadProbe = realProbe,
): Promise<boolean> {
  if (platform !== 'darwin') return false;
  try {
    const { size, blocks } = await probe.stat(file);
    // A file that takes up space is here; this spares a process per file.
    if (size === 0 || blocks > 0) return false;
    return (await probe.flags(file) & SF_DATALESS) !== 0;
  } catch {
    return false;
  }
}
