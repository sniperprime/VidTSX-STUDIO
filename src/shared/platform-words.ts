// Words that differ by platform. The text is written for Windows and stays as it
// is there; on macOS the same text names the Mac keys.

/** `process.platform` in the main process, `navigator.platform` in a page. */
export function isMac(platform: string): boolean {
  return platform === 'darwin' || platform.startsWith('Mac');
}

/** A page knows its own platform; elsewhere the caller says it. */
export function pagePlatform(): string {
  return typeof window === 'undefined' ? '' : (window.navigator?.platform ?? '');
}

/** `windows` everywhere but macOS, which reads `mac`. */
export function forPlatform(windows: string, mac: string, platform: string = pagePlatform()): string {
  return isMac(platform) ? mac : windows;
}

/** `Ctrl+Enter` reads `Cmd+Enter` on macOS. */
export function keyHint(text: string, platform: string = pagePlatform()): string {
  return isMac(platform) ? text.replaceAll('Ctrl+', 'Cmd+') : text;
}
