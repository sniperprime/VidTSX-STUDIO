// What closing the main window does (T24): hide it in the tray, or close it
// (which quits the app on Windows, not on macOS). Pure.

export interface CloseInputs {
  /** Settings > Background "Keep running in the tray when I close the window". */
  closeToTray: boolean;
  /** The app is quitting (tray Quit, an update install, Windows shutting down). */
  quitting: boolean;
  /** The tray icon exists; without it a hidden window could never be found again. */
  trayReady: boolean;
  /** Left out: as on Windows. */
  platform?: NodeJS.Platform;
}

export type CloseDecision = 'hide' | 'close';

export function decideClose(inputs: CloseInputs): CloseDecision {
  if (inputs.quitting || !inputs.closeToTray) return 'close';
  // On macOS the Dock icon brings a hidden window back, with or without the tray icon.
  if (!inputs.trayReady && inputs.platform !== 'darwin') return 'close';
  return 'hide';
}

/** Closing the window asks about running renders only where closing quits. */
export function closeAsksFirst(platform: NodeJS.Platform): boolean {
  return platform !== 'darwin';
}

/** The first close to the tray shows one notice; later ones do not. */
export function shouldShowTrayNotice(decision: CloseDecision, alreadyShown: boolean): boolean {
  return decision === 'hide' && !alreadyShown;
}
