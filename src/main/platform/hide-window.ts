// Hiding the main window (close with "Keep running" on). macOS needs two extra
// steps: ask the page to save now, since no close will follow, and leave full
// screen first, because hiding a full screen window leaves a black screen.

import type { BrowserWindow } from 'electron';
import { IPC } from '../../shared/ipc/channels';

export function hideMainWindow(win: BrowserWindow, platform: NodeJS.Platform): void {
  if (platform !== 'darwin') {
    win.hide();
    return;
  }
  // The page answers on the flush channel; nothing waits for it here.
  if (!win.webContents.isDestroyed()) win.webContents.send(IPC.STUDIO_FLUSH_REQUEST);
  if (!win.isFullScreen()) {
    win.hide();
    return;
  }
  win.once('leave-full-screen', () => {
    if (!win.isDestroyed()) win.hide();
  });
  win.setFullScreen(false);
}
