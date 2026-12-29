// The checks of the whisper-cli build script for Mac (scripts/mac/build-whisper.mjs).
// Nothing is downloaded or compiled here, so this also runs on Windows.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  RECORDED_BUILD,
  WHISPER_SOURCE,
  cmakeArgs,
  compareWithRecorded,
  outsideLibraries,
  requireCommit,
  requireMac,
  requireMinimumMacos,
  requireNoLocalPaths,
  requireTools,
} from './mac/build-whisper.mjs';

const BUILD = { sha256: 'a', size: 1, clang: 'clang 15', sdk: '14.2' };

describe('build-whisper', () => {
  it('builds the same release the app downloads on Windows', () => {
    const service = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'services', 'whisper.ts'), 'utf8');
    expect(service).toContain(`WHISPER_RELEASE_TAG = '${WHISPER_SOURCE.tag}'`);
  });

  it('records the SHA-256 of an accepted build with the tools that made it', () => {
    expect(RECORDED_BUILD.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(RECORDED_BUILD.size).toBeGreaterThan(0);
    expect(RECORDED_BUILD.clang).toContain('clang');
    expect(RECORDED_BUILD.sdk).not.toBe('');
  });

  it('asks cmake for a portable Metal build without local folder names', () => {
    const work = path.join('tmp', 'work');
    expect(cmakeArgs(work)).toEqual(
      expect.arrayContaining([
        path.join(work, 'src'),
        '-DGGML_METAL=ON',
        '-DGGML_METAL_EMBED_LIBRARY=ON',
        '-DBUILD_SHARED_LIBS=OFF',
        '-DCMAKE_OSX_ARCHITECTURES=arm64',
        '-DCMAKE_OSX_DEPLOYMENT_TARGET=15.0',
        '-DGGML_NATIVE=OFF',
        `-DCMAKE_C_FLAGS=-ffile-prefix-map=${work}=.`,
        `-DCMAKE_CXX_FLAGS=-ffile-prefix-map=${work}=.`,
      ]),
    );
  });

  it('runs only on an Apple Silicon Mac with the build tools', () => {
    expect(() => requireMac('darwin', 'arm64')).not.toThrow();
    expect(() => requireMac('win32', 'x64')).toThrow('Apple Silicon Mac');
    expect(() => requireMac('darwin', 'x64')).toThrow('Apple Silicon Mac');
    expect(() => requireTools(() => true)).not.toThrow();
    expect(() => requireTools((tool: string) => tool !== 'cmake')).toThrow('Missing build tools: cmake.');
  });

  it('stops when the tag points somewhere else', () => {
    expect(() => requireCommit(WHISPER_SOURCE.commit)).not.toThrow();
    expect(() => requireCommit('0'.repeat(40))).toThrow('Stopping.');
  });

  it('accepts only libraries that come with macOS', () => {
    const lines = (...names: string[]) =>
      ['whisper-cli:', ...names.map((name) => `\t${name} (compatibility version 1.0.0)`)].join('\n');
    const system = ['/usr/lib/libSystem.B.dylib', '/System/Library/Frameworks/Metal.framework/Versions/A/Metal'];
    expect(outsideLibraries(lines(...system))).toEqual([]);
    const outside = ['/opt/homebrew/opt/libomp/lib/libomp.dylib', '@rpath/libwhisper.1.dylib'];
    expect(outsideLibraries(lines(...system, ...outside))).toEqual(outside);
  });

  it('refuses a binary that needs a newer macOS', () => {
    expect(requireMinimumMacos('    minos 15.0\n      sdk 14.2')).toBe('15.0');
    expect(requireMinimumMacos('    minos 14.0')).toBe('14.0');
    expect(() => requireMinimumMacos('    minos 15.1')).toThrow('above 15.0');
    expect(() => requireMinimumMacos('nothing')).toThrow('does not say');
  });

  it('refuses a binary that carries a folder of this computer', () => {
    const folders = ['/private/var/work', '/Users/someone'];
    expect(() => requireNoLocalPaths(Buffer.from('./src/ggml.c'), folders)).not.toThrow();
    expect(() => requireNoLocalPaths(Buffer.from('\0/Users/someone/src/ggml.c\0'), folders)).toThrow('folder path');
  });

  it('says why a build differs from the recorded one', () => {
    expect(compareWithRecorded(BUILD, null)).toContain('Nothing is recorded');
    expect(compareWithRecorded(BUILD, BUILD)).toBe('Same as the recorded build.');
    expect(compareWithRecorded({ ...BUILD, sha256: 'b', sdk: '15.0' }, BUILD)).toContain('another sdk version');
    expect(compareWithRecorded({ ...BUILD, sha256: 'b' }, BUILD)).toContain('Do not ship it');
  });
});
