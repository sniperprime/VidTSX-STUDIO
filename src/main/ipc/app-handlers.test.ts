import { describe, expect, it, vi } from 'vitest';

const window = vi.hoisted(() => ({ current: null as { isFullScreen: () => boolean } | null }));

vi.mock('electron', () => ({
  app: { getVersion: () => '1.2.3', getName: () => 'VidTSX Studio' },
  BrowserWindow: { fromWebContents: () => window.current },
  shell: {},
}));
vi.mock('../services/packages/pending-open', () => ({ pendingPackageKind: () => null }));

const { handleAppGetInfo } = await import('./app-handlers');
const event = { sender: {} } as Electron.IpcMainInvokeEvent;

describe('handleAppGetInfo', () => {
  it('tells the page the platform and that its window is in full screen', async () => {
    window.current = { isFullScreen: () => true };
    await expect(handleAppGetInfo(event)).resolves.toEqual({
      version: '1.2.3',
      name: 'VidTSX Studio',
      platform: process.platform,
      fullScreen: true,
    });
  });

  it('answers "not full screen" when the asking page has no window', async () => {
    window.current = null;
    await expect(handleAppGetInfo(event)).resolves.toMatchObject({ fullScreen: false });
  });
});
