// A caller-named output never replaces another one, also when the two names
// differ only in letter case or in how an accent is written (AC-009.3).

import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { letterCaseOf } from '../../platform/path-identity';
import { claimOutputPath } from './output-claim';

const noJobs = { outputsInUse: () => [] as string[] };

let tmp: string;
beforeAll(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'vidtsx-claim-'));
  await fs.writeFile(path.join(tmp, 'there.mp4'), 'x');
});
afterAll(() => fs.rm(tmp, { recursive: true, force: true }));

/** Windows and a Mac's usual drive fold case; a drive set to tell case apart does not. */
const folds = () => process.platform === 'win32' || (process.platform === 'darwin' && letterCaseOf(tmp) !== 'sensitive');

describe('claimOutputPath', () => {
  it('claims a free path once, and again after release', async () => {
    const full = path.join(tmp, 'free.mp4');
    const release = await claimOutputPath(full, noJobs);
    expect(release).not.toBeNull();
    expect(await claimOutputPath(full, noJobs)).toBeNull();
    release?.();
    expect(await claimOutputPath(full, noJobs)).not.toBeNull();
  });

  it('refuses a file that is already there', async () => {
    expect(await claimOutputPath(path.join(tmp, 'there.mp4'), noJobs)).toBeNull();
  });

  it.runIf(folds())('lets only one of two names that differ in case through, asked at the same moment', async () => {
    const got = await Promise.all(
      ['Video.mp4', 'video.mp4'].map((name) => claimOutputPath(path.join(tmp, name), noJobs)),
    );
    expect(got.filter(Boolean)).toHaveLength(1);
  });

  it.runIf(folds())('refuses a name a waiting job holds in another case, also in a folder not made yet', async () => {
    const queue = { outputsInUse: () => [path.join(tmp, 'New Folder', 'Clip.mp4')] };
    expect(await claimOutputPath(path.join(tmp, 'new folder', 'clip.mp4'), queue)).toBeNull();
  });

  it.runIf(process.platform === 'darwin')('takes both ways of writing an accent as one name', async () => {
    const queue = { outputsInUse: () => [path.join(tmp, 'Caf\u00e9.mp4')] };
    expect(await claimOutputPath(path.join(tmp, 'Cafe\u0301.mp4'), queue)).toBeNull();
  });
});
