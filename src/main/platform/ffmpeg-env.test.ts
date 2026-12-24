import { describe, expect, it } from 'vitest';
import { ffmpegEnv } from './ffmpeg-env';

const DARWIN_BINARY = '/Apps/Studio/node_modules/@remotion/compositor-darwin-arm64/ffmpeg';

describe('ffmpegEnv', () => {
  it('points dyld at the folder of the binary on darwin and keeps the base environment', () => {
    expect(ffmpegEnv(DARWIN_BINARY, 'darwin', { PATH: '/usr/bin', HOME: '/Users/x' })).toEqual({
      PATH: '/usr/bin',
      HOME: '/Users/x',
      DYLD_LIBRARY_PATH: '/Apps/Studio/node_modules/@remotion/compositor-darwin-arm64',
    });
  });

  it('keeps spaces and non-Latin characters of the folder', () => {
    expect(ffmpegEnv('/Users/x/Uji ekspor é/ffprobe', 'darwin', {})).toEqual({
      DYLD_LIBRARY_PATH: '/Users/x/Uji ekspor é',
    });
  });

  it('does not change the base environment object', () => {
    const base = { PATH: '/usr/bin' };
    ffmpegEnv(DARWIN_BINARY, 'darwin', base);
    expect(base).toEqual({ PATH: '/usr/bin' });
  });

  it('leaves win32 alone', () => {
    expect(ffmpegEnv('C:\\app\\compositor-win32-x64-msvc\\ffmpeg.exe', 'win32', { PATH: 'C:\\' })).toBeUndefined();
  });

  it('leaves other platforms alone', () => {
    expect(ffmpegEnv('/opt/ffmpeg', 'linux', {})).toBeUndefined();
  });
});
