import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { hideMainWindow } from './hide-window';

function fakeWindow({ fullScreen = false, destroyed = false } = {}) {
  const win = new EventEmitter() as EventEmitter & Record<string, unknown>;
  const calls = { hide: vi.fn(), setFullScreen: vi.fn() };
  win.hide = calls.hide;
  win.setFullScreen = calls.setFullScreen;
  win.isFullScreen = () => fullScreen;
  win.isDestroyed = () => destroyed;
  return { win: win as never, emitter: win, ...calls };
}

describe('hiding the main window', () => {
  it('only hides on Windows, full screen or not', () => {
    const t = fakeWindow({ fullScreen: true });
    hideMainWindow(t.win, 'win32');
    expect(t.hide).toHaveBeenCalledTimes(1);
    expect(t.setFullScreen).not.toHaveBeenCalled();
  });

  it('hides a normal window at once on macOS', () => {
    const t = fakeWindow();
    hideMainWindow(t.win, 'darwin');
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

  it('does nothing more when the window is gone before full screen ends', () => {
    const t = fakeWindow({ fullScreen: true, destroyed: true });
    hideMainWindow(t.win, 'darwin');
    t.emitter.emit('leave-full-screen');
    expect(t.hide).not.toHaveBeenCalled();
  });
});
