// The real launcher on macOS (and other non-Windows): what a command started
// ends with it, as the Windows job object does. Harmless scripts in a throwaway
// folder; the program is this Node itself.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { launchCommand, type LaunchedCommand } from './launch-command';

let dir = '';

// Leaves a child behind that would run for 30 s, prints its pid and ends.
const LEAVE = `
const { spawn } = require('child_process');
const c = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], { stdio: process.argv[2] });
console.log(c.pid);
c.unref();`;

function collect(run: LaunchedCommand): Promise<{ code: number | null; out: string }> {
  let out = '';
  run.stdout.on('data', (d: Buffer) => (out += d.toString()));
  return run.exited.then((code) => ({ code, out }));
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

async function goneWithin(pid: number, ms: number): Promise<boolean> {
  const until = Date.now() + ms;
  while (alive(pid) && Date.now() < until) await new Promise((r) => setTimeout(r, 100));
  return !alive(pid);
}

describe.skipIf(process.platform === 'win32')('launchCommand outside Windows', () => {
  beforeAll(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'vidtsx-own-cmd-'));
    writeFileSync(path.join(dir, 'leave.js'), LEAVE);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const leave = (stdio: 'ignore' | 'inherit') =>
    collect(launchCommand({ programFile: process.execPath, args: ['leave.js', stdio], cwd: dir, totalCores: os.cpus().length }));

  it.each(['ignore', 'inherit'] as const)(
    'ends what the command left running (stdio %s) and reports the exit',
    async (stdio) => {
      const started = Date.now();
      const r = await leave(stdio);
      const child = Number(r.out.trim());
      try {
        expect(r.code).toBe(0);
        expect(Date.now() - started).toBeLessThan(10_000);
        expect(await goneWithin(child, 5_000)).toBe(true);
      } finally {
        if (child > 1 && alive(child)) process.kill(child, 'SIGKILL');
      }
    },
    45_000,
  );
});
