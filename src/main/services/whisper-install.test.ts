// SEC-05: the transcription engine is only run after the download engine has
// checked its SHA-256. The download is Windows only; macOS fetches no program.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HASH_MISMATCH } from './download-manager/download-checks';

const h = vi.hoisted(() => ({
  enqueueDownload: vi.fn(),
  copyFile: vi.fn(async () => undefined),
  unlink: vi.fn(async () => undefined),
}));

vi.mock('electron', () => ({ app: { getPath: () => '/tmp/whisper-install-test' } }));
vi.mock('fs/promises', () => {
  const api = {
    mkdir: async () => undefined,
    readdir: async () => [],
    rm: async () => undefined,
    rename: async () => undefined,
    copyFile: h.copyFile,
    unlink: h.unlink,
  };
  return { default: api, ...api };
});
vi.mock('fs', () => {
  const api = { existsSync: () => true, readFileSync: () => '' };
  return { default: api, ...api };
});
vi.mock('./download-manager', () => ({ enqueueDownload: h.enqueueDownload }));
vi.mock('../utils/paths', () => ({ getRemotionBinariesDir: () => '/tmp/remotion-binaries' }));

const { downloadWhisperBinary } = await import('./whisper');

const realPlatform = process.platform;
const setPlatform = (value: string): void => {
  Object.defineProperty(process, 'platform', { value, configurable: true });
};

beforeEach(() => {
  h.enqueueDownload.mockReset().mockResolvedValue(undefined);
  h.copyFile.mockClear();
});
afterEach(() => setPlatform(realPlatform));

describe('downloadWhisperBinary (SEC-05)', () => {
  it('gives the download engine a pinned release and its full SHA-256', async () => {
    setPlatform('win32');
    await downloadWhisperBinary();
    expect(h.enqueueDownload).toHaveBeenCalledTimes(1);
    const [options] = h.enqueueDownload.mock.calls[0] as [{ url: string; sha256: string }];
    expect(options.url).toMatch(/^https:\/\/github\.com\/ggml-org\/whisper\.cpp\/releases\/download\/v[\d.]+\//);
    expect(options.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('installs nothing when the hash does not match', async () => {
    setPlatform('win32');
    h.enqueueDownload.mockRejectedValue(new Error(HASH_MISMATCH));
    await expect(downloadWhisperBinary()).rejects.toThrow(HASH_MISMATCH);
    expect(h.copyFile).not.toHaveBeenCalled();
  });

  it('downloads nothing on macOS', async () => {
    setPlatform('darwin');
    await expect(downloadWhisperBinary()).rejects.toThrow(/not available/);
    expect(h.enqueueDownload).not.toHaveBeenCalled();
  });
});
