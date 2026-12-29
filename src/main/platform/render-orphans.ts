// macOS does not end a render's browser when the app is killed or crashes (and a
// paused render's ffmpeg stays stopped). So the app writes down every process a
// render starts, and ends the ones still alive at the next start, or at a quit
// that did not wait long enough. A cancelled render's ffmpeg also lingers, so a
// job that did not finish ends its own too. A process counts as ours only when both its id
// and its start time match: the system hands old ids to new programs.
// Windows is not touched.

import { RENDER_PROCESS } from '../services/render-queue/lower-priority';
import { treeBelow } from '../services/render-queue/process-suspend';

/** `ps` reports start times in whole seconds. */
const START_TOLERANCE_MS = 5_000;

export interface RunningProc {
  pid: number;
  ppid: number;
  startedAt: number;
  name: string;
}

export interface RenderProcessRecordDeps {
  platform: NodeJS.Platform;
  store: { read(): string | null; write(text: string): void };
  listProcesses(): RunningProc[];
  signal(pid: number, signal: 'SIGCONT' | 'SIGKILL'): void;
  now(): number;
  selfPid: number;
  log: { info(msg: string, meta?: Record<string, unknown>): void; warn(msg: string, meta?: Record<string, unknown>): void };
}

export interface RenderProcessRecord {
  add(pid: number, jobId?: string): void;
  remove(pid: number): void;
  /** End the render processes this job still has running (cancelled or failed).
   *  Returns the ids it signalled. */
  endJob(jobId: string): number[];
  /** End what is written down and still alive, with everything below it.
   *  Returns the ids it signalled. */
  killLeftovers(): number[];
}

interface Entry {
  pid: number;
  at: number;
  job?: string;
}

/** Seconds from `ps -o etime=`: [[days-]hours:]minutes:seconds. */
export function parsePsElapsed(text: string): number | null {
  const m = /^(?:(?:(\d+)-)?(\d+):)?(\d+):(\d+)$/.exec(text.trim());
  if (!m) return null;
  const [, days = '0', hours = '0', minutes, seconds] = m;
  return Number(days) * 86_400 + Number(hours) * 3_600 + Number(minutes) * 60 + Number(seconds);
}

function parseEntries(text: string | null): Entry[] {
  if (!text) return [];
  try {
    const value: unknown = JSON.parse(text);
    if (!Array.isArray(value)) return [];
    return value.filter((e): e is Entry => Number.isInteger((e as Entry | null)?.pid) && typeof (e as Entry).at === 'number');
  } catch {
    return [];
  }
}

export function createRenderProcessRecord(deps: RenderProcessRecordDeps): RenderProcessRecord {
  if (deps.platform !== 'darwin') return { add: () => undefined, remove: () => undefined, endJob: () => [], killLeftovers: () => [] };

  const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
  let entries: Entry[] = [];
  try {
    entries = parseEntries(deps.store.read());
  } catch (err) {
    deps.log.warn('Could not read the list of render processes', { error: message(err) });
  }

  const save = (): void => {
    try {
      deps.store.write(JSON.stringify(entries));
    } catch (err) {
      deps.log.warn('Could not save the list of render processes', { error: message(err) });
    }
  };
  const signal = (pid: number, sig: 'SIGCONT' | 'SIGKILL'): void => {
    try {
      deps.signal(pid, sig);
    } catch {
      // Already gone.
    }
  };

  /** End the chosen entries that are still the same processes, with everything
   *  below them, and drop them. Null when processes cannot be listed. */
  const end = (chosen: Entry[], wanted: (proc: RunningProc) => boolean): number[] | null => {
    if (chosen.length === 0) return [];
    let running: RunningProc[];
    try {
      running = deps.listProcesses();
    } catch (err) {
      deps.log.warn('Could not look for leftover render processes', { error: message(err) });
      return null;
    }
    const byPid = new Map(running.map((p) => [p.pid, p]));
    const ours = (e: Entry): boolean => {
      const proc = byPid.get(e.pid);
      return proc !== undefined && e.pid > 1 && e.pid !== deps.selfPid && Math.abs(proc.startedAt - e.at) <= START_TOLERANCE_MS && wanted(proc);
    };
    const roots = chosen.filter(ours).map((e) => e.pid);
    const pids = treeBelow(running, roots).filter((pid) => pid !== deps.selfPid);
    // Resume first: a paused process is let run before it is ended.
    for (const pid of pids) signal(pid, 'SIGCONT');
    for (const pid of pids) signal(pid, 'SIGKILL');
    if (pids.length > 0) deps.log.info('Ended leftover render processes', { pids });
    return pids;
  };

  return {
    add(pid, jobId) {
      entries = [...entries.filter((e) => e.pid !== pid), { pid, at: deps.now(), job: jobId }];
      save();
    },
    remove(pid) {
      entries = entries.filter((e) => e.pid !== pid);
      save();
    },
    endJob(jobId) {
      const chosen = entries.filter((e) => e.job === jobId);
      const pids = end(chosen, (proc) => RENDER_PROCESS.test(proc.name));
      if (!pids || pids.length === 0) return [];
      entries = entries.filter((e) => !pids.includes(e.pid));
      save();
      return pids;
    },
    killLeftovers() {
      if (entries.length === 0) return [];
      const pids = end(entries, () => true);
      if (!pids) return [];
      entries = [];
      save();
      return pids;
    },
  };
}
