import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { keepFileDate } from './keep-file-date';

let tmp: string;
let from: string;
let to: string;

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'vidtsx-keep-date-'));
  from = path.join(tmp, 'original');
  to = path.join(tmp, '-copy with space');
  await fs.writeFile(from, 'x');
  await fs.writeFile(to, 'x');
  const old = new Date('2025-03-04T05:06:07.891Z');
  await fs.utimes(to, old, old);
});
afterEach(() => fs.rm(tmp, { recursive: true, force: true }));

const modified = async (file: string) => (await fs.stat(file, { bigint: true })).mtimeNs;

describe('keepFileDate', () => {
  it.runIf(process.platform === 'darwin')('gives the copy the exact date of the original, also a read-only one', async () => {
    await fs.chmod(to, 0o444);
    await keepFileDate(from, to);
    expect(await modified(to)).toBe(await modified(from));
  });

  it.runIf(process.platform === 'darwin')('fails when the original is gone, and makes no file for a missing copy', async () => {
    await expect(keepFileDate(path.join(tmp, 'gone'), to)).rejects.toThrow();
    await keepFileDate(from, path.join(tmp, 'missing'));
    await expect(fs.stat(path.join(tmp, 'missing'))).rejects.toThrow();
  });

  it('leaves the copy alone where the file copy already keeps the date', async () => {
    const before = await modified(to);
    await keepFileDate(from, to, 'win32');
    expect(await modified(to)).toBe(before);
  });
});
