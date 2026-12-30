// Copying picked files into a folder (Assets and Workspace), and AC-009.9: a
// file still in iCloud is named, not copied.

import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { importFilesInto, notDownloadedMessage } from './file-import';

let tmp: string;
beforeAll(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'vidtsx-import-'));
  await fs.mkdir(path.join(tmp, 'from'));
  await fs.writeFile(path.join(tmp, 'from', 'a.mp4'), 'a');
  await fs.writeFile(path.join(tmp, 'from', 'cloud.mp4'), 'b');
});
afterAll(() => fs.rm(tmp, { recursive: true, force: true }));

const from = (name: string) => path.join(tmp, 'from', name);
const inCloud = async (file: string) => file.endsWith('cloud.mp4');

describe('importFilesInto', () => {
  it('copies, and numbers a name that is taken', async () => {
    const to = await fs.mkdtemp(path.join(tmp, 'to-'));
    const first = await importFilesInto({ sourcePaths: [from('a.mp4')] }, to);
    const second = await importFilesInto({ sourcePaths: [from('a.mp4')] }, to);
    expect(first).toEqual({ importedFiles: [path.join(to, 'a.mp4')] });
    expect(second).toEqual({ importedFiles: [path.join(to, 'a_1.mp4')] });
  });

  it('copies what is here and leaves what is still in iCloud, with nothing half made', async () => {
    const to = await fs.mkdtemp(path.join(tmp, 'to-'));
    const got = await importFilesInto({ sourcePaths: [from('cloud.mp4'), from('a.mp4')], reportNotDownloaded: true }, to, inCloud);
    expect(got.notDownloaded).toEqual([from('cloud.mp4')]);
    expect(got.importedFiles).toEqual([path.join(to, 'a.mp4')]);
    expect(got.error).toBe(notDownloadedMessage([from('cloud.mp4')]));
    expect(await fs.readdir(to)).toEqual(['a.mp4']);
  });

  it('copies an iCloud file as before for a caller that does not ask', async () => {
    const to = await fs.mkdtemp(path.join(tmp, 'to-'));
    expect(await importFilesInto({ sourcePaths: [from('cloud.mp4')] }, to, inCloud)).toEqual({ importedFiles: [path.join(to, 'cloud.mp4')] });
  });

  it('fails as before when a file cannot be copied', async () => {
    const to = await fs.mkdtemp(path.join(tmp, 'to-'));
    await expect(importFilesInto({ sourcePaths: [from('gone.mp4')] }, to)).rejects.toThrow(/ENOENT/);
  });
});

describe('notDownloadedMessage', () => {
  it('names one file, and counts several', () => {
    expect(notDownloadedMessage(['/x/My clip.mp4'])).toBe("My clip.mp4 isn't on this Mac yet. Download it in Finder, then try again.");
    expect(notDownloadedMessage(['/x/a', '/x/b'])).toBe("2 files aren't on this Mac yet. Download them in Finder, then try again.");
  });
});
