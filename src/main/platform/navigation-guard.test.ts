import { EventEmitter } from 'events';
import type { BrowserWindow, WebContents, WebPreferences } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const electron = vi.hoisted(() => {
  const youtube = { name: 'youtube' };
  return { youtube, openExternal: vi.fn(async (_url: string) => {}) };
});
vi.mock('electron', () => ({
  shell: { openExternal: electron.openExternal },
  session: { fromPartition: () => electron.youtube },
}));

import { guardNavigation, hardenWebview, isAppPage, webviewKind } from './navigation-guard';

const BASE = 'http://127.0.0.1:3200';
const PRELOAD = '/app/out/preload/preview-preload.js';
const APP = 'file:///app/out/renderer/index.html';

class FakeContents extends EventEmitter {
  session: unknown = {};
  url = APP;
  openHandler?: (details: { url: string }) => { action: string };
  getURL = () => this.url;
  setWindowOpenHandler = (handler: (details: { url: string }) => { action: string }) => {
    this.openHandler = handler;
  };
}

/** Emits a navigation event and says whether it was refused. */
function go(contents: FakeContents, name: 'will-navigate' | 'will-redirect', url: string, isMainFrame = true): boolean {
  const event = { url, isMainFrame, preventDefault: vi.fn() };
  contents.emit(name, event);
  return event.preventDefault.mock.calls.length > 0;
}

function guarded(devServerUrl?: string) {
  const contents = new FakeContents();
  guardNavigation({ webContents: contents } as unknown as BrowserWindow, {
    devServerUrl,
    previewBaseUrl: () => BASE,
    previewPreload: PRELOAD,
  });
  return contents;
}

function attach(contents: FakeContents, params: Record<string, string>, preferences: WebPreferences = {}) {
  const event = { preventDefault: vi.fn() };
  contents.emit('will-attach-webview', event, preferences, params);
  return { refused: event.preventDefault.mock.calls.length > 0, preferences };
}

beforeEach(() => electron.openExternal.mockClear());

describe('the main window (SEC-02)', () => {
  it('may reload its own page', () => {
    expect(go(guarded(), 'will-navigate', APP)).toBe(false);
    expect(go(guarded(), 'will-navigate', `${APP}#queue`)).toBe(false);
    expect(electron.openExternal).not.toHaveBeenCalled();
  });

  it.each(['file:///etc/passwd', 'file:///app/out/renderer/other.html', `${APP}?x=1`, 'javascript:alert(1)', 'data:text/html,x', 'x-apple.systempreferences:x', 'nonsense'])(
    'refuses %s and opens nothing',
    (url) => {
      expect(go(guarded(), 'will-navigate', url)).toBe(true);
      expect(electron.openExternal).not.toHaveBeenCalled();
    },
  );

  it.each(['https://example.com/a', 'http://127.0.0.1:3200/preview', 'mailto:help@example.com?subject=Hi'])(
    'stays put and hands %s to the system',
    (url) => {
      expect(go(guarded(), 'will-navigate', url)).toBe(true);
      expect(electron.openExternal).toHaveBeenCalledWith(url);
    },
  );

  it('keeps working when the system cannot open the link', async () => {
    electron.openExternal.mockRejectedValueOnce(new Error('no mail app'));
    expect(go(guarded(), 'will-navigate', 'mailto:help@example.com')).toBe(true);
    await Promise.resolve();
  });

  it('allows the development server, and only it', () => {
    const contents = guarded('http://localhost:5173');
    contents.url = 'http://localhost:5173/';
    expect(go(contents, 'will-navigate', 'http://localhost:5173/?t=1')).toBe(false);
    expect(go(contents, 'will-navigate', 'http://localhost:9999/')).toBe(true);
  });

  it('opens no new window', () => {
    expect(guarded().openHandler?.({ url: 'https://example.com' })).toEqual({ action: 'deny' });
    expect(electron.openExternal).not.toHaveBeenCalled();
  });

  it('judges an address it cannot read as not the app', () => {
    expect(isAppPage('::', APP)).toBe(false);
    expect(isAppPage(APP, '')).toBe(false);
  });
});

describe('attaching a webview (SEC-03)', () => {
  it('takes the preload and Node away from the YouTube one', () => {
    const { refused, preferences } = attach(
      guarded(),
      { src: 'https://www.youtube.com', partition: 'persist:youtube-tester' },
      { preload: '/somewhere/evil.js', nodeIntegration: true, contextIsolation: false, webSecurity: false },
    );
    expect(refused).toBe(false);
    expect(preferences).toEqual({ nodeIntegration: false, nodeIntegrationInSubFrames: false, contextIsolation: true, webSecurity: true });
  });

  it('gives the preview one the app preload, whatever the page asked for', () => {
    const { refused, preferences } = attach(
      guarded(),
      { src: `${BASE}/preview` },
      { preload: '/somewhere/evil.js', nodeIntegration: true, webSecurity: false },
    );
    expect(refused).toBe(false);
    expect(preferences).toEqual({ preload: PRELOAD, nodeIntegration: false, nodeIntegrationInSubFrames: false, contextIsolation: true, webSecurity: false });
  });

  it.each([
    ['another site', { src: 'https://example.com' }],
    ['another YouTube page', { src: 'https://www.youtube.com/watch?v=x', partition: 'persist:youtube-tester' }],
    ['the YouTube redirector', { src: 'https://www.youtube.com/redirect?q=https://example.com', partition: 'persist:youtube-tester' }],
    ['YouTube over http', { src: 'http://www.youtube.com', partition: 'persist:youtube-tester' }],
    ['a look-alike host', { src: 'https://www.youtube.com.example.com', partition: 'persist:youtube-tester' }],
    ['a name before the host', { src: 'https://x@www.youtube.com', partition: 'persist:youtube-tester' }],
    ['YouTube without its own storage', { src: 'https://www.youtube.com' }],
    ['another page of the module server', { src: `${BASE}/asset?path=x` }],
    ['another local port', { src: 'http://127.0.0.1:9999/preview' }],
    ['a local file', { src: 'file:///etc/passwd' }],
    ['no address', {}],
  ])('refuses %s', (_name, params) => {
    expect(attach(guarded(), params as Record<string, string>).refused).toBe(true);
  });

  it('refuses a preview while the module server is not running', () => {
    expect(webviewKind(`${BASE}/preview`, undefined, null)).toBeNull();
  });

  it('drops an old-style preload address too', () => {
    const preferences = { preloadURL: 'file:///evil.js' } as unknown as WebPreferences;
    hardenWebview('youtube', preferences, PRELOAD);
    expect(preferences).not.toHaveProperty('preloadURL');
  });
});

describe('inside a webview (SEC-03)', () => {
  const guest = (session: unknown) => {
    const main = guarded();
    const contents = new FakeContents();
    contents.session = session;
    main.emit('did-attach-webview', {}, contents as unknown as WebContents);
    return contents;
  };

  it('lets YouTube move to any https host, for Google sign-in', () => {
    const youtube = guest(electron.youtube);
    expect(go(youtube, 'will-navigate', 'https://accounts.google.com/signin')).toBe(false);
    expect(go(youtube, 'will-redirect', 'https://consent.youtube.com/')).toBe(false);
  });

  it.each(['http://example.com', 'file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,x'])(
    'keeps YouTube away from %s, also by redirect',
    (url) => {
      const youtube = guest(electron.youtube);
      expect(go(youtube, 'will-navigate', url)).toBe(true);
      expect(go(youtube, 'will-redirect', url)).toBe(true);
    },
  );

  it('keeps a preview on the module server', () => {
    const preview = guest({});
    expect(go(preview, 'will-navigate', `${BASE}/preview`)).toBe(false);
    expect(go(preview, 'will-navigate', 'https://example.com')).toBe(true);
    expect(go(preview, 'will-redirect', 'http://127.0.0.1:9999/')).toBe(true);
  });

  it('leaves frames inside the page to the page', () => {
    expect(go(guest(electron.youtube), 'will-redirect', 'http://ads.example.com', false)).toBe(false);
  });

  it('opens no new window from either', () => {
    expect(guest(electron.youtube).openHandler?.({ url: 'https://x' })).toEqual({ action: 'deny' });
    expect(guest({}).openHandler?.({ url: 'https://x' })).toEqual({ action: 'deny' });
  });
});
