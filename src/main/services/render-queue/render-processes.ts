// The list of processes this app's renders started, on disk in the app data
// folder, with the real `ps` and `kill` behind it (platform/render-orphans.ts).

import { execFileSync } from 'child_process';
import { readFileSync, renameSync, writeFileSync } from 'fs';
import { logEngine } from '../../../logging/log-engine';
import { createRenderProcessRecord, parsePsElapsed, type RenderProcessRecord, type RunningProc } from '../../platform/render-orphans';
import { getRenderProcessRecordFile } from '../../utils/paths';

const log = logEngine.createLogger('RenderProcesses');
let record: RenderProcessRecord | null = null;

function listProcesses(): RunningProc[] {
  const out = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,etime=,comm='], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  const now = Date.now();
  const rows: RunningProc[] = [];
  for (const line of out.split('\n')) {
    // The program's path comes last: it may hold spaces.
    const [pid, ppid, elapsed, ...path] = line.trim().split(/\s+/);
    const seconds = parsePsElapsed(elapsed ?? '');
    if (seconds === null) continue;
    const name = path.join(' ').split('/').pop() ?? '';
    rows.push({ pid: Number(pid), ppid: Number(ppid), startedAt: now - seconds * 1_000, name });
  }
  return rows;
}

/** One record per app run; the first use reads what the last run left. */
export function getRenderProcessRecord(): RenderProcessRecord {
  record ??= createRenderProcessRecord({
    platform: process.platform,
    store: {
      read: () => {
        try {
          return readFileSync(getRenderProcessRecordFile(), 'utf8');
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
          throw err;
        }
      },
      write: (text) => {
        const file = getRenderProcessRecordFile();
        writeFileSync(`${file}.tmp`, text, 'utf8');
        renameSync(`${file}.tmp`, file);
      },
    },
    listProcesses,
    signal: (pid, sig) => {
      process.kill(pid, sig);
    },
    now: () => Date.now(),
    selfPid: process.pid,
    log,
  });
  return record;
}
