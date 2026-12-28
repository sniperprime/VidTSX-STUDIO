// The menu bar / tray icon per platform. macOS wants a small black-and-alpha
// "template" image that it recolours for a light or dark menu bar; a
// `name@2x.png` beside the file is picked up for Retina screens.

/** The icon file, relative to the resources folder. */
export function trayIconFile(platform: NodeJS.Platform): string {
  if (platform === 'darwin') return 'icons/trayTemplate.png';
  return platform === 'win32' ? 'icon.ico' : 'icon.png';
}

/** On macOS a click on the menu bar icon opens its menu (which has Open), so
 *  it must not bring the window forward as well. */
export function trayClickOpensWindow(platform: NodeJS.Platform): boolean {
  return platform !== 'darwin';
}
