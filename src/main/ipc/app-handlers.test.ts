import { beforeEach, describe, expect, it, vi } from 'vitest';

const window = vi.hoisted(() => ({ current: null as { isFullScreen: () => boolean } | null }));
const openExternal = vi.hoisted(() => vi.fn(async (_url: string) => {}));

vi.mock('electron', () => ({
  app: { getVersion: () => '1.2.3', getName: () => 'VidTSX Studio' },
  BrowserWindow: { fromWebContents: () => window.current },
  shell: { openExternal },
  session: {},
}));
vi.mock('../services/packages/pending-open', () => ({ pendingPackageKind: () => null }));

const { handleAppGetInfo, handleAppOpenExternal } = await import('./app-handlers');
const { LINK_REFUSED_MESSAGE } = await import('../platform/navigation-guard');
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

const open = (url: unknown) => handleAppOpenExternal({} as Electron.IpcMainInvokeEvent, { url } as { url: string });

beforeEach(() => openExternal.mockClear());

describe('handleAppOpenExternal (SEC-01)', () => {
  it.each([
    ['https://vidtsx.com/a?b=1', 'https://vidtsx.com/a?b=1'],
    ['http://example.com/x', 'http://example.com/x'],
    ['mailto:help@example.com?subject=Two%20words', 'mailto:help@example.com?subject=Two%20words'],
    ['  HTTPS://Example.com  ', 'https://example.com/'],
  ])('opens %s', async (url, opened) => {
    expect(await open(url)).toEqual({ success: true });
    expect(openExternal).toHaveBeenCalledWith(opened);
  });

  it.each([
    ['a file', 'file:///etc/passwd'],
    ['a script', 'javascript:alert(1)'],
    ['inline data', 'data:text/html,<b>x</b>'],
    ['another app', 'x-apple.systempreferences:com.apple.preference.security'],
    ['a Windows path', 'C:\\Windows\\System32\\calc.exe'],
    ['a broken address', 'http://'],
    ['not an address', 'vidtsx.com'],
    ['nothing', ''],
    ['not text', 42],
    ['a missing value', undefined],
    ['an endless address', `https://example.com/${'a'.repeat(3000)}`],
  ])('refuses %s with a plain message', async (_name, url) => {
    expect(await open(url)).toEqual({ success: false, error: LINK_REFUSED_MESSAGE });
    expect(openExternal).not.toHaveBeenCalled();
  });

  it('says so when the system cannot open a good link', async () => {
    openExternal.mockRejectedValueOnce(new Error('no browser'));
    expect(await open('https://vidtsx.com')).toEqual({ success: false, error: 'no browser' });
  });
});
