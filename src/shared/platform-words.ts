// Words that differ by platform. The text is written for Windows and stays as it
// is there; on macOS the same text names the Mac keys.

/** `process.platform` in the main process, `navigator.platform` in a page. */
function isMac(platform: string): boolean {
  return platform === 'darwin' || platform.startsWith('Mac');
}

/** A page knows its own platform; elsewhere the caller says it. */
function pagePlatform(): string {
  return typeof window === 'undefined' ? '' : (window.navigator?.platform ?? '');
}

/** `Ctrl+Enter` reads `Cmd+Enter` on macOS. */
export function keyHint(text: string, platform: string = pagePlatform()): string {
  return isMac(platform) ? text.replaceAll('Ctrl+', 'Cmd+') : text;
}
