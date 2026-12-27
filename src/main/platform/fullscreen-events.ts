// Tells a window's page when the window enters or leaves full screen on macOS.
// The window buttons are gone in full screen, so the page drops its title bar.
import { IPC } from '../../shared/ipc/channels';
import type { AppFullScreenChangedEvent } from '../../shared/ipc/types';

export interface FullScreenWindow {
  on(event: 'enter-full-screen' | 'leave-full-screen', listener: () => void): unknown;
  webContents: { send(channel: string, payload: AppFullScreenChangedEvent): void };
}

export function installFullScreenEvents(
  win: FullScreenWindow,
  platform: NodeJS.Platform = process.platform,
): void {
  if (platform !== 'darwin') return;
  const send = (fullScreen: boolean): void => {
    win.webContents.send(IPC.APP_FULLSCREEN_CHANGED, { fullScreen });
  };
  win.on('enter-full-screen', () => send(true));
  win.on('leave-full-screen', () => send(false));
}
