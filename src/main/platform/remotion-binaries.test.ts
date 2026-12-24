import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getRemotionBinariesDir } from '../utils/paths';
import { remotionCompositorPackage } from './remotion-binaries';

const electron = vi.hoisted(() => ({ app: { isPackaged: true, getPath: () => '.', getAppPath: () => '.' } }));
vi.mock('electron', () => electron);

describe('remotionCompositorPackage', () => {
  it('names the Windows and Apple Silicon compositors', () => {
    expect(remotionCompositorPackage('win32', 'x64')).toBe('compositor-win32-x64-msvc');
    expect(remotionCompositorPackage('darwin', 'arm64')).toBe('compositor-darwin-arm64');
  });

  it('returns null for targets the app is not built for', () => {
    expect(remotionCompositorPackage('darwin', 'x64')).toBeNull();
    expect(remotionCompositorPackage('win32', 'arm64')).toBeNull();
    expect(remotionCompositorPackage('linux', 'x64')).toBeNull();
  });
});

describe('getRemotionBinariesDir', () => {
  const resources = path.join('app', 'resources');
  const real = { platform: process.platform, arch: process.arch, resourcesPath: process.resourcesPath };

  function runAs(platform: NodeJS.Platform, arch: string): void {
    Object.defineProperty(process, 'platform', { value: platform, configurable: true });
    Object.defineProperty(process, 'arch', { value: arch, configurable: true });
  }

  const unpacked = (name: string): string =>
    path.join(resources, 'app.asar.unpacked', 'node_modules', '@remotion', name);

  beforeEach(() => {
    electron.app.isPackaged = true;
    Object.defineProperty(process, 'resourcesPath', { value: resources, configurable: true });
  });

  afterEach(() => {
    runAs(real.platform, real.arch);
    Object.defineProperty(process, 'resourcesPath', { value: real.resourcesPath, configurable: true });
  });

  it('points a packaged Mac build at the unpacked darwin compositor', () => {
    runAs('darwin', 'arm64');
    expect(getRemotionBinariesDir()).toBe(unpacked('compositor-darwin-arm64'));
  });

  it('points a packaged Windows build at the unpacked win32 compositor', () => {
    runAs('win32', 'x64');
    expect(getRemotionBinariesDir()).toBe(unpacked('compositor-win32-x64-msvc'));
  });

  it('returns null in a packaged build for an unsupported target', () => {
    runAs('linux', 'x64');
    expect(getRemotionBinariesDir()).toBeNull();
  });

  it('returns null in dev so Remotion resolves its own compositor', () => {
    electron.app.isPackaged = false;
    runAs('darwin', 'arm64');
    expect(getRemotionBinariesDir()).toBeNull();
  });
});
