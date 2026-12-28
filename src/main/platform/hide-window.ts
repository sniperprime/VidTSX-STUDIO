// Hiding the main window (close with "Keep running" on). On macOS, hiding a
// full screen window leaves a black screen, so it leaves full screen first.
// The page stays alive while hidden, so its autosave goes on as usual.

import type { BrowserWindow } from 'electron';

export function hideMainWindow(win: BrowserWindow, platform: NodeJS.Platform): void {
  if (platform !== 'darwin' || !win.isFullScreen()) {
    win.hide();
    return;
  }
  win.once('leave-full-screen', () => {
    if (!win.isDestroyed()) win.hide();
  });
  win.setFullScreen(false);
}
