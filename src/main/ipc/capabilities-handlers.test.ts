import { describe, expect, it, vi } from 'vitest';

const whisper = vi.hoisted(() => ({ installed: (): boolean => false }));
const logged = vi.hoisted(() => vi.fn());

vi.mock('../services/whisper', () => ({ isWhisperInstalled: () => whisper.installed() }));
vi.mock('../../logging/log-engine', () => ({
  logEngine: { createLogger: () => ({ error: logged }) },
}));

const { handleAppGetCapabilities } = await import('./capabilities-handlers');

describe('handleAppGetCapabilities', () => {
  it('answers with the platform, the processor and every capability', async () => {
    const res = await handleAppGetCapabilities();
    expect(res).toMatchObject({ success: true, platform: process.platform, arch: process.arch });
    expect(res.success && Object.keys(res.capabilities)).toHaveLength(9);
  });

  it('answers a plain failure and logs the detail', async () => {
    const boom = new Error('EACCES /secret/path');
    whisper.installed = () => {
      throw boom;
    };
    await expect(handleAppGetCapabilities()).resolves.toEqual({
      success: false,
      error: 'Could not check which features are available.',
    });
    expect(logged).toHaveBeenCalledWith(expect.any(String), boom);
  });
});
