// Gives a copy the modified date of its original. Windows' file copy keeps that
// date; the macOS one stamps the copy with the time of copying, and the library
// index compares dates exactly. `touch -r` keeps it to the nanosecond, while
// Node's utimes rounds to microseconds.

import { execFile } from 'child_process';
import { promisify } from 'util';

const run = promisify(execFile);

export async function keepFileDate(from: string, to: string, platform: NodeJS.Platform = process.platform): Promise<void> {
  if (platform !== 'darwin') return;
  // -c: a copy that has gone is not made again as an empty file.
  await run('/usr/bin/touch', ['-c', '-m', '-r', from, to]);
}
