// AC-009.7 and AC-009.10: a library folder that is gone or may not be read is
// said so, and never shown as an empty folder.

import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DENIED_FOLDER, MISSING_FOLDER, folderProblem, libraryListError, libraryProblemOf } from './library-access-error';

const fail = (code: string) => () => {
  throw Object.assign(new Error(code), { code });
};

let tmp: string;
beforeAll(async () => { tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'vidtsx-access-')); });
afterAll(() => fs.rm(tmp, { recursive: true, force: true }));

describe('libraryProblemOf', () => {
  it.each([['EPERM', 'denied'], ['EACCES', 'denied'], ['ENOENT', 'missing'], ['ENOTDIR', 'missing']] as const)('reads %s as %s', (code, problem) => {
    expect(libraryProblemOf(Object.assign(new Error(code), { code }))).toBe(problem);
  });

  it('leaves any other failure alone', () => {
    expect(libraryProblemOf(Object.assign(new Error('x'), { code: 'EMFILE' }))).toBeNull();
    expect(libraryProblemOf('boom')).toBeNull();
  });
});

describe('folderProblem', () => {
  it('finds nothing wrong with a folder that can be read', async () => {
    expect(folderProblem(tmp)).toBeNull();
    expect(folderProblem(path.join(tmp, 'gone'))).toBe('missing');
  });

  it.each(['EPERM', 'EACCES'])('calls a folder that refuses with %s denied', (code) => {
    expect(folderProblem(tmp, fail(code))).toBe('denied');
  });
});

describe('libraryListError', () => {
  const root = path.join(path.sep, 'Volumes', 'USB', 'Library');
  const open = (bad: Record<string, string>) => (folder: string) => {
    if (bad[folder]) fail(bad[folder])();
  };

  it('names the trouble for the library and the folders in it, on a Mac', () => {
    expect(libraryListError(root, root, 'darwin', open({ [root]: 'ENOENT' }))).toBe(MISSING_FOLDER);
    const sub = path.join(root, 'music');
    expect(libraryListError(root, sub, 'darwin', open({ [sub]: 'EPERM' }))).toBe(DENIED_FOLDER);
    expect(libraryListError(root, sub, 'darwin', open({}))).toBeNull();
  });

  it('says nothing for folders outside the library, or on Windows', () => {
    const other = path.join(path.sep, 'Users', 'me', 'projects');
    expect(libraryListError(root, other, 'darwin', fail('EPERM'))).toBeNull();
    expect(libraryListError(root, root, 'win32', fail('EPERM'))).toBeNull();
  });
});
