// The library path fix for the packaged Mac compositor (scripts/mac/fix-dylib-paths.cjs).
// The Xcode tools are replaced by a small model of each file, so this also runs on Windows.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

type Run = (tool: string, args: string[]) => string;

const { fixDylibPaths } = createRequire(import.meta.url)('./mac/fix-dylib-paths.cjs') as {
  fixDylibPaths: (dir: string, run: Run) => number;
};

const SYSTEM = '/usr/lib/libSystem.B.dylib';
let dir = '';
let calls: string[];
let libraries: Record<string, string[]>;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fix-dylib-'));
  calls = [];
  libraries = {
    ffmpeg: ['libavcodec.dylib', 'libavutil.dylib', SYSTEM],
    ffprobe: ['libavutil.dylib', SYSTEM],
    remotion: ['libavcodec.dylib', SYSTEM],
    'libavcodec.dylib': ['libavutil.dylib', SYSTEM],
    'libavutil.dylib': [SYSTEM],
  };
  for (const name of [...Object.keys(libraries), 'index.js']) fs.writeFileSync(path.join(dir, name), '');
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const run: Run = (tool, args) => {
  const file = args[args.length - 1];
  const name = path.basename(file);
  if (tool === 'otool') {
    const own = name.endsWith('.dylib') ? [name] : [];
    if (args[0] === '-D') return [`${file}:`, ...own, ''].join('\n');
    const listed = [...own, ...libraries[name]].map((lib) => `\t${lib} (compatibility version 1.0.0, current version 1.2.3)`);
    return [`${file}:`, ...listed, ''].join('\n');
  }
  calls.push(`${tool} ${name}`);
  if (tool === 'install_name_tool') {
    for (let i = 0; args[i] === '-change'; i += 3) {
      libraries[name] = libraries[name].map((lib) => (lib === args[i + 1] ? args[i + 2] : lib));
    }
  }
  return '';
};

describe('fixDylibPaths', () => {
  it('points every bare name at the folder of the file, and leaves system libraries alone', () => {
    expect(fixDylibPaths(dir, run)).toBe(4);
    expect(libraries).toEqual({
      ffmpeg: ['@loader_path/libavcodec.dylib', '@loader_path/libavutil.dylib', SYSTEM],
      ffprobe: ['@loader_path/libavutil.dylib', SYSTEM],
      remotion: ['@loader_path/libavcodec.dylib', SYSTEM],
      'libavcodec.dylib': ['@loader_path/libavutil.dylib', SYSTEM],
      'libavutil.dylib': [SYSTEM],
    });
  });

  it('signs each changed file again, after the change', () => {
    fixDylibPaths(dir, run);
    expect(calls.filter((call) => call.endsWith(' ffmpeg'))).toEqual(['install_name_tool ffmpeg', 'codesign ffmpeg']);
    expect(calls).not.toContain('codesign libavutil.dylib');
  });

  it('changes nothing on a second run', () => {
    fixDylibPaths(dir, run);
    calls = [];
    expect(fixDylibPaths(dir, run)).toBe(0);
    expect(calls).toEqual([]);
  });

  it('fails when a library is not in the folder', () => {
    fs.rmSync(path.join(dir, 'libavutil.dylib'));
    expect(() => fixDylibPaths(dir, run)).toThrow('needs libavutil.dylib, not in its folder');
  });

  it('fails when a bare name is still there after the change', () => {
    const noChange: Run = (tool, args) => (tool === 'install_name_tool' ? '' : run(tool, args));
    expect(() => fixDylibPaths(dir, noChange)).toThrow('by bare name');
  });

  it('fails when a tool fails', () => {
    const broken: Run = (tool, args) => {
      if (tool === 'codesign') throw new Error('codesign failed');
      return run(tool, args);
    };
    expect(() => fixDylibPaths(dir, broken)).toThrow('codesign failed');
  });
});
