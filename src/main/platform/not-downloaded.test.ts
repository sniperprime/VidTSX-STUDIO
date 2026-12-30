import { describe, expect, it, vi } from 'vitest';
import { isNotDownloaded, type DownloadProbe } from './not-downloaded';

const probe = (size: number, blocks: number, flags: number | Error): DownloadProbe => ({
  stat: vi.fn(async () => ({ size, blocks })),
  flags: vi.fn(async () => {
    if (flags instanceof Error) throw flags;
    return flags;
  }),
});
const DATALESS = 0x40000000;

describe('isNotDownloaded', () => {
  it('is true for a Mac file that is only listed, not stored here', async () => {
    expect(await isNotDownloaded('/f.mp4', 'darwin', probe(1000, 0, DATALESS | 0x20))).toBe(true);
  });

  it('does not ask for the flags of a file that takes up space', async () => {
    const stored = probe(1000, 8, DATALESS);
    expect(await isNotDownloaded('/f.mp4', 'darwin', stored)).toBe(false);
    expect(stored.flags).not.toHaveBeenCalled();
  });

  it('is false for an empty file and for a sparse one without the flag', async () => {
    expect(await isNotDownloaded('/f', 'darwin', probe(0, 0, DATALESS))).toBe(false);
    expect(await isNotDownloaded('/f', 'darwin', probe(1000, 0, 0))).toBe(false);
  });

  it('leaves the file to the copy when it cannot be looked at, and never looks on Windows', async () => {
    expect(await isNotDownloaded('/f', 'darwin', probe(1000, 0, new Error('no stat')))).toBe(false);
    const win = probe(1000, 0, DATALESS);
    expect(await isNotDownloaded('C:\\f', 'win32', win)).toBe(false);
    expect(win.stat).not.toHaveBeenCalled();
  });

  it.runIf(process.platform === 'darwin')('reads an ordinary file on this Mac as downloaded', async () => {
    expect(await isNotDownloaded(__filename)).toBe(false);
  });
});
