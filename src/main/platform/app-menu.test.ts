import type { MenuItemConstructorOptions } from 'electron';
import { describe, expect, it, vi } from 'vitest';
import { buildAppMenuTemplate } from './app-menu';

const actions = () => ({ openSettings: vi.fn(), openDocs: vi.fn(), openLogFolder: vi.fn() });

const items = (menu: MenuItemConstructorOptions | undefined) => (menu?.submenu ?? []) as MenuItemConstructorOptions[];

const everyRole = (template: MenuItemConstructorOptions[]) =>
  template.flatMap((menu) => [menu.role, ...items(menu).map((item) => item.role)]).filter(Boolean);

const click = (item: MenuItemConstructorOptions | undefined) =>
  (item?.click as (() => void) | undefined)?.();

describe('buildAppMenuTemplate', () => {
  it('gives macOS the six standard menus', () => {
    const template = buildAppMenuTemplate('darwin', actions())!;
    expect(template.map((menu) => menu.label ?? menu.role)).toEqual([
      'VidTSX Studio', 'File', 'editMenu', 'View', 'windowMenu', 'help',
    ]);
    expect(everyRole(template)).toEqual(
      expect.arrayContaining(['about', 'quit', 'hide', 'close', 'togglefullscreen', 'zoomIn', 'zoomOut', 'resetZoom']),
    );
  });

  it.each(['win32', 'linux'] as const)('gives %s no menu', (platform) => {
    expect(buildAppMenuTemplate(platform, actions(), true)).toBeNull();
  });

  it('keeps reload and the developer tools out unless this is a dev run', () => {
    const roles = (isDev?: boolean) => everyRole(buildAppMenuTemplate('darwin', actions(), isDev)!);
    for (const role of ['reload', 'forceReload', 'toggleDevTools']) {
      expect(roles()).not.toContain(role);
      expect(roles(true)).toContain(role);
    }
  });

  it('opens Settings on Command+, and runs the Help items', () => {
    const calls = actions();
    const template = buildAppMenuTemplate('darwin', calls)!;
    const settings = items(template[0]).find((item) => item.label === 'Settings…');
    expect(settings?.accelerator).toBe('Command+,');
    click(settings);
    items(template[5]).forEach(click);
    expect(calls.openSettings).toHaveBeenCalledOnce();
    expect(calls.openDocs).toHaveBeenCalledOnce();
    expect(calls.openLogFolder).toHaveBeenCalledOnce();
  });
});
