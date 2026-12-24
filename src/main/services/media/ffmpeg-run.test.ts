// A binary that does not run must reach the screen as a plain sentence, with the
// detail in the log. An ordinary ffmpeg failure keeps its exit code and stderr.

import { EventEmitter } from 'events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isUserError } from '../../../shared/errors/user-error';
import { probeMedia, runFfmpeg } from './ffmpeg-run';

const { spawnMock, logError } = vi.hoisted(() => ({ spawnMock: vi.fn(), logError: vi.fn() }));

vi.mock('child_process', () => ({ spawn: (...args: unknown[]) => spawnMock(...args) }));
vi.mock('@remotion/renderer', () => ({
  RenderInternals: { getExecutablePath: ({ type }: { type: string }) => `/tools/${type}` },
}));
vi.mock('../../utils/paths', () => ({ getRemotionBinariesDir: () => null }));
vi.mock('../../../logging/log-engine', () => ({
  logEngine: { createLogger: () => ({ error: logError, warn: vi.fn(), info: vi.fn(), debug: vi.fn() }) },
}));

const PLAIN = "The video tool couldn't run. Restart the app and try again.";
const DYLD = 'dyld[123]: Library not loaded: libavdevice.dylib\n  Referenced from: /tools/ffmpeg\n';

/** The next spawn answers with what `act` emits. */
function nextProcess(act: (proc: EventEmitter & { stdout: EventEmitter; stderr: EventEmitter }) => void): void {
  spawnMock.mockImplementationOnce(() => {
    const proc = Object.assign(new EventEmitter(), {
      stdout: new EventEmitter(),
      stderr: new EventEmitter(),
      kill: vi.fn(),
    });
    queueMicrotask(() => act(proc));
    return proc;
  });
}

async function failureOf(run: Promise<unknown>): Promise<Error> {
  const err = await run.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(Error);
  return err as Error;
}

const calls = [
  ['runFfmpeg', 'ffmpeg', () => runFfmpeg(['-i', 'in.mp4', 'out.mp4'])],
  ['probeMedia', 'ffprobe', () => probeMedia('in.mp4')],
] as const;

describe.each(calls)('%s', (_name, binary, call) => {
  beforeEach(() => {
    spawnMock.mockReset();
    logError.mockReset();
  });

  it('gives a plain message and logs the detail when the binary cannot start', async () => {
    nextProcess((proc) => proc.emit('error', new Error(`spawn /tools/${binary} ENOENT`)));
    const err = await failureOf(call());
    expect(isUserError(err)).toBe(true);
    expect(err.message).toBe(PLAIN);
    expect(JSON.stringify(logError.mock.calls)).toContain('ENOENT');
  });

  it('does the same when macOS kills it for a missing library', async () => {
    nextProcess((proc) => {
      proc.stderr.emit('data', Buffer.from(DYLD));
      proc.emit('close', null, 'SIGABRT');
    });
    const err = await failureOf(call());
    expect(err.message).toBe(PLAIN);
    expect(JSON.stringify(logError.mock.calls)).toContain('Library not loaded');
  });

  it('keeps the exit code and stderr of an ordinary failure', async () => {
    nextProcess((proc) => {
      proc.stderr.emit('data', Buffer.from('in.mp4: Invalid data found\n'));
      proc.emit('close', 1, null);
    });
    const err = await failureOf(call());
    expect(err.message).toBe(`${binary} exited with code 1: in.mp4: Invalid data found`);
  });
});
