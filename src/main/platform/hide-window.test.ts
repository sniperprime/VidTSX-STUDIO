import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { hideMainWindow } from './hide-window';

function fakeWindow({ fullScreen = false, pageGone = false } = {}) {
  const win = new EventEmitter() as EventEmitter & Record<string, unknown>;
  const calls = { hide: vi.fn(), send: vi.fn(), setFullScreen: vi.fn() };
  win.hide = calls.hide;
  win.setFullScreen = calls.setFullScreen;
  win.isFullScreen = () => fullScreen;
  win.isDestroyed = () => false;
  win.webContents = { send: calls.send, isDestroyed: () => pageGone };
  return { win: win as never, emitter: win, ...calls };
}

describe('hiding the main window', () => {
  it('only hides on Windows', () => {
    const t = fakeWindow({ fullScreen: true });
    hideMainWindow(t.win, 'win32');
    expect(t.hide).toHaveBeenCalledTimes(1);
    expect(t.send).not.toHaveBeenCalled();
    expect(t.setFullScreen).not.toHaveBeenCalled();
  });

  it('on macOS asks the page to save, then hides', () => {
    const t = fakeWindow();
    hideMainWindow(t.win, 'darwin');
    expect(t.send).toHaveBeenCalledWith('studio:flush:request');
    expect(t.hide).toHaveBeenCalledTimes(1);
  });

  it('on macOS leaves full screen before hiding', () => {
    const t = fakeWindow({ fullScreen: true });
    hideMainWindow(t.win, 'darwin');
    expect(t.setFullScreen).toHaveBeenCalledWith(false);
    expect(t.hide).not.toHaveBeenCalled();
    t.emitter.emit('leave-full-screen');
    expect(t.hide).toHaveBeenCalledTimes(1);
  });

  it('still hides when the page is gone', () => {
    const t = fakeWindow({ pageGone: true });
    hideMainWindow(t.win, 'darwin');
    expect(t.send).not.toHaveBeenCalled();
    expect(t.hide).toHaveBeenCalledTimes(1);
  });
});
