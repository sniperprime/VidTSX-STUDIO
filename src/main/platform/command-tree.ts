// Ends an own-command job's program and everything below it outside Windows,
// which has a job object for this. The process group alone misses a child that
// opened a group of its own: Remotion starts its browser that way, so a
// cancelled render would leave it running.

import { execFileSync } from 'child_process';
import { parseRows } from '../services/render-queue/lower-priority';
import { treeBelow } from '../services/render-queue/process-suspend';

export interface CommandTreeDeps {
  /** One "pid ppid name" line per running process. */
  list(): string;
  signal(pid: number, signal: 'SIGSTOP' | 'SIGKILL'): void;
}

const real: CommandTreeDeps = {
  list: () => execFileSync('ps', ['-A', '-o', 'pid=,ppid=,comm='], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }),
  signal: (pid, signal) => {
    process.kill(pid, signal);
  },
};

/** `leader` started its own process group. Call while it is still running. */
export function endCommandTree(leader: number, deps: CommandTreeDeps = real): void {
  const send = (pid: number, signal: 'SIGSTOP' | 'SIGKILL') => {
    try {
      deps.signal(pid, signal);
    } catch {
      // Already gone.
    }
  };
  // Held still first, so nothing new starts between the listing and the kill.
  send(-leader, 'SIGSTOP');
  let below: number[] = [];
  try {
    below = treeBelow(parseRows(deps.list()), [leader]);
  } catch {
    // No listing: the group is still ended below.
  }
  send(-leader, 'SIGKILL');
  for (const pid of below) if (pid !== leader) send(pid, 'SIGKILL');
}
