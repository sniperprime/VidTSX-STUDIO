import { describe, expect, it } from 'vitest';
import { codeLoadingError } from './code-loading-check';

const check = (program: string, args: string[], platform: NodeJS.Platform = 'darwin') =>
  codeLoadingError('/proj', program, args, platform);

describe('codeLoadingError on macOS: env', () => {
  it.each([
    [['npx', 'some-package']],
    [['NODE_OPTIONS=--require=/tmp/outside.js', 'node', 'render.mjs']],
    [['DYLD_INSERT_LIBRARIES=/tmp/x.dylib', 'node', 'render.mjs']],
    [['-S', 'node render.mjs']],
  ])('refuses %j (it changes what the command loads)', (args) => {
    expect(check('/usr/bin/env', args)).toMatch(/^"env" can change what a command loads/);
  });

  it('still allows the program named directly', () => {
    expect(check('/usr/local/bin/node', ['render.mjs'])).toBeNull();
  });

  it('leaves Windows as it was', () => {
    expect(codeLoadingError('C:\\proj', 'C:\\tools\\env.exe', ['node', 'render.mjs'], 'win32')).toBeNull();
  });
});
