import { describe, expect, it, vi } from 'vitest';
import { createRenderProcessRecord, parsePsElapsed, type RunningProc } from './render-orphans';

const NOW = 1_000_000_000;

function setup(options: { platform?: NodeJS.Platform; saved?: string | null; running?: RunningProc[] } = {}) {
  let saved = options.saved ?? null;
  const signals: Array<[number, string]> = [];
  const listProcesses = vi.fn(() => options.running ?? []);
  const warn = vi.fn();
  const record = createRenderProcessRecord({
    platform: options.platform ?? 'darwin',
    store: {
      read: () => saved,
      write: (text) => {
        saved = text;
      },
    },
    listProcesses,
    signal: (pid, sig) => {
      signals.push([pid, sig]);
    },
    now: () => NOW,
    selfPid: 999,
    log: { info: vi.fn(), warn },
  });
  return { record, signals, listProcesses, warn, saved: () => saved };
}

const left = (entries: Array<{ pid: number; at: number }>) => JSON.stringify(entries);
const proc = (pid: number, ppid: number, startedAt = NOW - 60_000, name = 'chrome-headless-shell'): RunningProc => ({ pid, ppid, startedAt, name });

describe('parsePsElapsed', () => {
  it('reads every form ps prints', () => {
    expect(parsePsElapsed('00:07')).toBe(7);
    expect(parsePsElapsed('12:05')).toBe(725);
    expect(parsePsElapsed('01:00:00')).toBe(3600);
    expect(parsePsElapsed('2-01:00:01')).toBe(2 * 86400 + 3601);
  });

  it('returns null for anything else', () => {
    expect(parsePsElapsed('')).toBeNull();
    expect(parsePsElapsed('soon')).toBeNull();
  });
});

describe('createRenderProcessRecord', () => {
  it('ends what a cancelled job left running, and nothing of another job', () => {
    const { record, signals, saved } = setup({
      running: [proc(50, 999, NOW, 'ffmpeg'), proc(60, 999, NOW, 'ffmpeg'), proc(70, 999, NOW, 'node')],
    });
    record.add(50, 'a');
    record.add(60, 'b');
    record.add(70, 'a');
    expect(record.endJob('a')).toEqual([50]);
    expect(signals).toEqual([[50, 'SIGCONT'], [50, 'SIGKILL']]);
    expect((JSON.parse(saved()!) as Array<{ pid: number }>).map((e) => e.pid)).toEqual([60, 70]);
  });

  it('does not list processes for a job that left nothing', () => {
    const { record, listProcesses } = setup();
    record.add(50, 'a');
    record.remove(50);
    expect(record.endJob('a')).toEqual([]);
    expect(listProcesses).not.toHaveBeenCalled();
  });

  it('writes a started process down and forgets it when it ends', () => {
    const { record, saved } = setup();
    record.add(50);
    expect(JSON.parse(saved()!)).toEqual([{ pid: 50, at: NOW }]);
    record.remove(50);
    expect(JSON.parse(saved()!)).toEqual([]);
  });

  it('resumes and then ends what a dead app left, its children too', () => {
    const { record, signals, saved } = setup({
      saved: left([{ pid: 50, at: NOW - 60_000 }]),
      running: [proc(50, 1), proc(51, 50), proc(52, 51), proc(70, 1)],
    });
    expect(record.killLeftovers()).toEqual([50, 51, 52]);
    expect(signals).toEqual([
      [50, 'SIGCONT'], [51, 'SIGCONT'], [52, 'SIGCONT'],
      [50, 'SIGKILL'], [51, 'SIGKILL'], [52, 'SIGKILL'],
    ]);
    expect(JSON.parse(saved()!)).toEqual([]);
  });

  it('leaves another program alone that now has the same process id', () => {
    const { record, signals, saved } = setup({
      saved: left([{ pid: 50, at: NOW - 3_600_000 }]),
      running: [proc(50, 1, NOW - 10_000)],
    });
    expect(record.killLeftovers()).toEqual([]);
    expect(signals).toEqual([]);
    expect(JSON.parse(saved()!)).toEqual([]);
  });

  it('never signals itself or the system', () => {
    const { record, signals } = setup({
      saved: left([{ pid: 999, at: NOW - 60_000 }, { pid: 1, at: NOW - 60_000 }]),
      running: [proc(999, 1), proc(1, 0)],
    });
    expect(record.killLeftovers()).toEqual([]);
    expect(signals).toEqual([]);
  });

  it('does not list processes when nothing is written down', () => {
    const { record, listProcesses } = setup();
    expect(record.killLeftovers()).toEqual([]);
    expect(listProcesses).not.toHaveBeenCalled();
  });

  it('starts empty from a damaged record', () => {
    for (const saved of ['{not json', '{"pid":1}', '[{"pid":"x","at":1}, null]']) {
      const { record } = setup({ saved, running: [proc(50, 1)] });
      expect(record.killLeftovers()).toEqual([]);
    }
  });

  it('keeps the record when processes cannot be listed', () => {
    const entries = left([{ pid: 50, at: NOW - 60_000 }]);
    const { record, listProcesses, warn, saved } = setup({ saved: entries });
    listProcesses.mockImplementation(() => {
      throw new Error('ps failed');
    });
    expect(record.killLeftovers()).toEqual([]);
    expect(warn).toHaveBeenCalled();
    expect(saved()).toBe(entries);
  });

  it('does nothing at all on Windows', () => {
    const entries = left([{ pid: 50, at: NOW - 60_000 }]);
    const { record, listProcesses, saved } = setup({ platform: 'win32', saved: entries, running: [proc(50, 1)] });
    record.add(60);
    record.remove(50);
    expect(record.killLeftovers()).toEqual([]);
    expect(record.endJob('a')).toEqual([]);
    expect(listProcesses).not.toHaveBeenCalled();
    expect(saved()).toBe(entries);
  });
});
