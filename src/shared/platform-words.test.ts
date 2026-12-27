import { afterEach, describe, expect, it, vi } from 'vitest';
import { keyHint } from './platform-words';

afterEach(() => vi.unstubAllGlobals());

describe('keyHint', () => {
  it.each(['darwin', 'MacIntel'])('names the Mac key on %s', (platform) => {
    expect(keyHint('Redo (Ctrl+Shift+Z), Ctrl+scroll', platform)).toBe('Redo (Cmd+Shift+Z), Cmd+scroll');
  });

  it.each(['win32', 'Win32', 'linux', ''])('leaves the text alone on "%s"', (platform) => {
    expect(keyHint('Ctrl+Enter', platform)).toBe('Ctrl+Enter');
  });

  it('asks the page for its platform, and keeps the text where there is no page', () => {
    expect(keyHint('Ctrl+Enter')).toBe('Ctrl+Enter');
    vi.stubGlobal('window', { navigator: { platform: 'MacIntel' } });
    expect(keyHint('Ctrl+Enter')).toBe('Cmd+Enter');
    vi.stubGlobal('window', {});
    expect(keyHint('Ctrl+Enter')).toBe('Ctrl+Enter');
  });
});
