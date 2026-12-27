import { describe, expect, it } from 'vitest';
import { IPC } from '../../shared/ipc/channels';
import { installFullScreenEvents, type FullScreenWindow } from './fullscreen-events';

function fakeWindow() {
  const listeners = new Map<string, () => void>();
  const sent: unknown[] = [];
  const win: FullScreenWindow = {
    on: (event, listener) => listeners.set(event, listener),
    webContents: { send: (channel, payload) => sent.push([channel, payload]) },
  };
  return { win, listeners, sent };
}

describe('installFullScreenEvents', () => {
  it('pushes both changes to the page on macOS', () => {
    const { win, listeners, sent } = fakeWindow();
    installFullScreenEvents(win, 'darwin');
    listeners.get('enter-full-screen')?.();
    listeners.get('leave-full-screen')?.();
    expect(sent).toEqual([
      [IPC.APP_FULLSCREEN_CHANGED, { fullScreen: true }],
      [IPC.APP_FULLSCREEN_CHANGED, { fullScreen: false }],
    ]);
  });

  it.each(['win32', 'linux'] as const)('listens to nothing on %s', (platform) => {
    const { win, listeners, sent } = fakeWindow();
    installFullScreenEvents(win, platform);
    expect(listeners.size).toBe(0);
    expect(sent).toEqual([]);
  });
});
