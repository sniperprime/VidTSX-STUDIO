// The macOS side of helpers/processes.ts: the render processes of a test's app,
// what state they are in, and whether the app holds off sleep. A pid must be
// read while the app is alive: once it dies, its children move to pid 1.
import { execFileSync } from 'node:child_process';
import type { ElectronApplication } from '@playwright/test';

interface MacProc {
  pid: number;
  ppid: number;
  stat: string;
  nice: number;
  /** CPU seconds used so far. */
  cpu: number;
  name: string;
}

const RENDER = /^(chrome-headless-shell|chrome|ffmpeg|ffprobe|remotion)$/i;

function allProcesses(): MacProc[] {
  const out = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,stat=,nice=,time=,comm='], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  const rows: MacProc[] = [];
  for (const line of out.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(-?\d+)\s+([\d:.]+)\s+(.+?)\s*$/.exec(line);
    if (!m) continue;
    const cpu = m[5].split(':').reduce((total, part) => total * 60 + Number(part), 0);
    rows.push({ pid: Number(m[1]), ppid: Number(m[2]), stat: m[3], nice: Number(m[4]), cpu, name: m[6].split('/').pop() ?? m[6] });
  }
  return rows;
}

/** Every process below `rootPid` (children, grandchildren, ...). */
export function macDescendants(rootPid: number): MacProc[] {
  const procs = allProcesses();
  const below = new Set<number>([rootPid]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const p of procs) {
      if (!below.has(p.pid) && below.has(p.ppid)) {
        below.add(p.pid);
        grew = true;
      }
    }
  }
  return procs.filter((p) => p.pid !== rootPid && below.has(p.pid));
}

/** Render processes anywhere below `rootPid`. */
export function macRenderProcesses(rootPid: number): MacProc[] {
  return macDescendants(rootPid).filter((p) => RENDER.test(p.name));
}

/** These processes as they are now (gone ones are left out). */
export function macProcesses(pids: number[]): MacProc[] {
  const wanted = new Set(pids);
  return allProcesses().filter((p) => wanted.has(p.pid) && !p.stat.startsWith('Z'));
}

/** Kill `rootPid` and everything below it, as `taskkill /T /F` does on Windows. */
export function macKillTree(rootPid: number): void {
  // Listed before the first kill: a child of a dead process moves to pid 1.
  for (const pid of [rootPid, ...macDescendants(rootPid).map((p) => p.pid)]) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // Already gone.
    }
  }
}

/** The main processes of an app started on `profile` (helpers carry --type=). */
export function macMainPids(profile: string): number[] {
  const out = execFileSync('ps', ['-A', '-ww', '-o', 'pid=,command='], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  return out
    .split('\n')
    .filter((line) => line.includes(`--user-data-dir=${profile}`) && !line.includes('--type='))
    .map((line) => Number(line.trim().split(/\s+/)[0]));
}

/** Those of `seen` that still run, under the same name. */
export function stillAlive(seen: Array<{ pid: number; name: string }>): MacProc[] {
  const wanted = new Map(seen.map((p) => [p.pid, p.name]));
  return allProcesses().filter((p) => wanted.get(p.pid) === p.name && !p.stat.startsWith('Z'));
}

/** True while the app's process holds the system awake. */
export function holdsSleep(appPid: number): boolean {
  const out = execFileSync('pmset', ['-g', 'assertions'], { encoding: 'utf8' });
  return out.split('\n').some((line) => line.includes(`pid ${appPid}(`) && /NoIdleSleepAssertion|PreventUserIdleSystemSleep/.test(line));
}

/** Kill only the app's main process, as a crash would: its children are left. */
export async function crashApp(app: ElectronApplication): Promise<void> {
  const proc = app.process();
  const exited = new Promise<void>((resolve) => proc.once('exit', () => resolve()));
  process.kill(proc.pid as number, 'SIGKILL');
  await exited;
}
