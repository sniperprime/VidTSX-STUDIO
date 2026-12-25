// The Mac part of the electron-builder afterPack check (after-pack-check.cjs).
// File modes are passed in, so these tests also run on Windows, which has no executable bit.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';

interface PackContext {
  electronPlatformName: string;
  arch: number;
  appOutDir: string;
  packager: { appInfo: { productFilename: string } };
}

const { darwinBinaryProblems, checkEsbuildPair, fixCompositorLibraries } = createRequire(import.meta.url)('./after-pack-check.cjs') as {
  darwinBinaryProblems: (modes: Map<string, number>) => string[];
  checkEsbuildPair: (context: PackContext) => void;
  fixCompositorLibraries: (context: PackContext, fix: (dir: string) => number) => void;
};

const COMPOSITOR = 'node_modules/@remotion/compositor-darwin-arm64';
const PROGRAMS = [
  'node_modules/@esbuild/darwin-arm64/bin/esbuild',
  `${COMPOSITOR}/ffmpeg`,
  `${COMPOSITOR}/ffprobe`,
  `${COMPOSITOR}/remotion`,
  'node_modules/@anthropic-ai/claude-agent-sdk-darwin-arm64/claude',
];
const LIBRARIES = [
  `${COMPOSITOR}/libavcodec.dylib`,
  `${COMPOSITOR}/libavdevice.dylib`,
  `${COMPOSITOR}/libavfilter.dylib`,
  `${COMPOSITOR}/libavformat.dylib`,
  `${COMPOSITOR}/libavutil.dylib`,
  `${COMPOSITOR}/libswresample.dylib`,
  `${COMPOSITOR}/libswscale.dylib`,
  'node_modules/better-sqlite3/build/Release/better_sqlite3.node',
  'node_modules/onnxruntime-node/bin/napi-v6/darwin/arm64/onnxruntime_binding.node',
  'node_modules/@rspack/binding-darwin-arm64/rspack.darwin-arm64.node',
];
const SHARP = 'node_modules/@img/sharp-darwin-arm64/lib/sharp-darwin-arm64-0.35.6.node';

function completePackage(): Map<string, number> {
  return new Map([
    ...PROGRAMS.map((file): [string, number] => [file, 0o100755]),
    ...[...LIBRARIES, SHARP].map((file): [string, number] => [file, 0o100644]),
  ]);
}

describe('darwinBinaryProblems', () => {
  it('passes a complete package', () => {
    expect(darwinBinaryProblems(completePackage())).toEqual([]);
  });

  it.each([...PROGRAMS, ...LIBRARIES])('flags %s missing', (file) => {
    const modes = completePackage();
    modes.delete(file);
    expect(darwinBinaryProblems(modes)).toEqual([`${file} is missing from app.asar.unpacked`]);
  });

  it('flags the sharp binding missing, whatever its version', () => {
    const modes = completePackage();
    modes.delete(SHARP);
    expect(darwinBinaryProblems(modes)).toEqual(['@img/sharp-darwin-arm64 has no .node binding in app.asar.unpacked']);
  });

  it.each(PROGRAMS)('flags %s without the executable bit', (file) => {
    const modes = completePackage().set(file, 0o100644);
    expect(darwinBinaryProblems(modes)).toEqual([`${file} is not executable`]);
  });
});

describe('checkEsbuildPair', () => {
  let dir = '';
  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  function packageWith(platform: 'darwin' | 'win32', versions: Record<string, string>): PackContext {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'after-pack-'));
    const resources = platform === 'darwin' ? path.join(dir, 'App.app', 'Contents', 'Resources') : path.join(dir, 'resources');
    for (const [name, version] of Object.entries(versions)) {
      const folder = path.join(resources, 'app.asar.unpacked', 'node_modules', name);
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, 'package.json'), JSON.stringify({ version }));
    }
    return { electronPlatformName: platform, arch: platform === 'darwin' ? 3 : 1, appOutDir: dir, packager: { appInfo: { productFilename: 'App' } } };
  }

  it.each([['darwin', 'darwin-arm64'], ['win32', 'win32-x64']] as const)('%s: one version passes, two versions fail', (platform, target) => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    checkEsbuildPair(packageWith(platform, { esbuild: '0.28.1', [`@esbuild/${target}`]: '0.28.1' }));
    expect(log).toHaveBeenCalledWith(`after-pack-check: ok, esbuild 0.28.1 ships with its own ${target} binary`);
    fs.rmSync(dir, { recursive: true, force: true });
    expect(() => checkEsbuildPair(packageWith(platform, { esbuild: '0.25.0', [`@esbuild/${target}`]: '0.28.1' }))).toThrow(
      `esbuild 0.25.0 ships with @esbuild/${target} 0.28.1`,
    );
  });

  it('darwin: a missing binary package fails', () => {
    expect(() => checkEsbuildPair(packageWith('darwin', { esbuild: '0.28.1' }))).toThrow('@esbuild/darwin-arm64 missing');
  });
});

describe('fixCompositorLibraries', () => {
  afterEach(() => vi.restoreAllMocks());
  const packed = (platform: string): PackContext => ({
    electronPlatformName: platform, arch: 3, appOutDir: 'dist', packager: { appInfo: { productFilename: 'App' } },
  });

  it('darwin: fixes the compositor folder inside the app', () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const fix = vi.fn(() => 9);
    fixCompositorLibraries(packed('darwin'), fix);
    expect(fix).toHaveBeenCalledWith(path.join('dist', 'App.app', 'Contents', 'Resources', 'app.asar.unpacked', COMPOSITOR));
  });

  it('win32: does nothing', () => {
    const fix = vi.fn(() => 0);
    fixCompositorLibraries(packed('win32'), fix);
    expect(fix).not.toHaveBeenCalled();
  });

  it('darwin: a failed fix fails the build', () => {
    expect(() => fixCompositorLibraries(packed('darwin'), () => { throw new Error('no library'); })).toThrow('no library');
  });
});
