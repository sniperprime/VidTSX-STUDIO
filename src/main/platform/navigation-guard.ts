// Where the app may go (SEC-01, SEC-02, SEC-03), the same on every platform:
// which links leave it, and what its window and webviews may load.

import { session, shell, type BrowserWindow, type WebContents, type WebPreferences } from 'electron';
import { logEngine } from '../../logging/log-engine';

export const LINK_REFUSED_MESSAGE = "This link can't be opened. Only web and email links work.";

const LINK_PROTOCOLS = ['https:', 'http:', 'mailto:'];
/** The longest address Windows opens. */
const MAX_LINK_LENGTH = 2081;
/** The one address the YouTube webview may start on; it may move on from there. */
const YOUTUBE_START = 'https://www.youtube.com/';
const YOUTUBE_PARTITION = 'persist:youtube-tester';

export type WebviewKind = 'youtube' | 'preview';

export interface NavigationGuardOptions {
  /** Set in development only; the app page is then served from this origin. */
  devServerUrl?: string;
  /** The module server, null until it has started. */
  previewBaseUrl: () => string | null;
  /** The one preload a preview webview gets. */
  previewPreload: string;
}

function parse(raw: unknown): URL | null {
  if (typeof raw !== 'string') return null;
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

/** The address to hand to the system, or null when this one must not leave the app. */
export function safeExternalUrl(raw: unknown): string | null {
  const url = parse(raw);
  if (!url || !LINK_PROTOCOLS.includes(url.protocol)) return null;
  return url.href.length <= MAX_LINK_LENGTH ? url.href : null;
}

/** True when the window may go there: only to the page it is already showing. */
export function isAppPage(target: string, current: string, devServerUrl?: string): boolean {
  const to = parse(target);
  if (!to) return false;
  const dev = parse(devServerUrl);
  if (dev && to.origin === dev.origin) return true;
  const from = parse(current);
  if (!from) return false;
  to.hash = '';
  from.hash = '';
  return to.href === from.href;
}

/** Which of the app's two webviews this is, or null for one it does not have. */
export function webviewKind(src: string | undefined, partition: string | undefined, previewBaseUrl: string | null): WebviewKind | null {
  const url = parse(src);
  if (!url || url.username || url.password) return null;
  if (url.href === YOUTUBE_START) return partition === YOUTUBE_PARTITION ? 'youtube' : null;
  const preview = parse(previewBaseUrl);
  return preview && url.origin === preview.origin && url.pathname === '/preview' && !partition ? 'preview' : null;
}

/** A webview never gets Node or a preload of the page's choosing. */
export function hardenWebview(kind: WebviewKind, preferences: WebPreferences, previewPreload: string): void {
  delete (preferences as { preloadURL?: string }).preloadURL;
  if (kind === 'preview') preferences.preload = previewPreload;
  else delete preferences.preload;
  preferences.nodeIntegration = false;
  preferences.nodeIntegrationInSubFrames = false;
  preferences.contextIsolation = true;
  // The preview loads the user's local media and keeps web security off, as before.
  if (kind === 'youtube') preferences.webSecurity = true;
}

/** YouTube may move between hosts (Google sign-in) over https; a preview stays on the module server. */
export function guestNavigationAllowed(kind: WebviewKind, target: string, previewBaseUrl: string | null): boolean {
  const url = parse(target);
  if (!url) return false;
  if (kind === 'youtube') return url.protocol === 'https:';
  return url.origin === parse(previewBaseUrl)?.origin;
}

function refused(what: string, target: string): void {
  // The protocol only: an address can carry tokens.
  logEngine.warn('Navigation', `Refused ${what}`, { protocol: parse(target)?.protocol ?? 'none' });
}

function guardGuest(guest: WebContents, options: NavigationGuardOptions): void {
  const kind: WebviewKind = guest.session === session.fromPartition(YOUTUBE_PARTITION) ? 'youtube' : 'preview';
  const check = (event: { preventDefault(): void; url: string; isMainFrame: boolean }) => {
    if (!event.isMainFrame || guestNavigationAllowed(kind, event.url, options.previewBaseUrl())) return;
    event.preventDefault();
    refused(`a ${kind} webview navigation`, event.url);
  };
  guest.on('will-navigate', check);
  guest.on('will-redirect', check);
  guest.setWindowOpenHandler(() => ({ action: 'deny' }));
}

/** Call once for the main window, before it loads its page. */
export function guardNavigation(win: BrowserWindow, options: NavigationGuardOptions): void {
  const contents = win.webContents;
  contents.on('will-navigate', (event) => {
    if (isAppPage(event.url, contents.getURL(), options.devServerUrl)) return;
    event.preventDefault();
    // A clicked web or email link opens outside, as appOpenExternal would.
    const link = safeExternalUrl(event.url);
    if (!link) return refused('a window navigation', event.url);
    void shell.openExternal(link).catch(() => refused('a link the system could not open', link));
  });
  contents.setWindowOpenHandler(({ url }) => {
    refused('a new window', url);
    return { action: 'deny' };
  });
  contents.on('will-attach-webview', (event, preferences, params) => {
    const kind = webviewKind(params.src, params.partition, options.previewBaseUrl());
    if (kind) return hardenWebview(kind, preferences, options.previewPreload);
    event.preventDefault();
    refused('a webview', params.src);
  });
  contents.on('did-attach-webview', (_event, guest) => guardGuest(guest, options));
}
