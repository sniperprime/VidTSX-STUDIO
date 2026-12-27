// The application menu of the macOS app. Elsewhere there is none: the answer is
// null. Pure: the caller gives the actions and says whether this is a dev run.
import type { MenuItemConstructorOptions } from 'electron';

export interface AppMenuActions {
  openSettings(): void;
  openDocs(): void;
  openLogFolder(): void;
}

export function buildAppMenuTemplate(
  platform: NodeJS.Platform,
  actions: AppMenuActions,
  isDev = false,
): MenuItemConstructorOptions[] | null {
  if (platform !== 'darwin') return null;
  const separator: MenuItemConstructorOptions = { type: 'separator' };
  const devItems: MenuItemConstructorOptions[] = isDev
    ? [separator, { role: 'reload' }, { role: 'forceReload' }, { role: 'toggleDevTools' }]
    : [];

  return [
    {
      // macOS shows the app's own name here, whatever the label says.
      label: 'VidTSX Studio',
      submenu: [
        { role: 'about' },
        separator,
        { label: 'Settings…', accelerator: 'Command+,', click: () => actions.openSettings() },
        separator,
        { role: 'services' },
        separator,
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        separator,
        { role: 'quit' },
      ],
    },
    { label: 'File', submenu: [{ role: 'close' }] },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'togglefullscreen' },
        separator,
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'resetZoom' },
        ...devItems,
      ],
    },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        { label: 'Documentation', click: () => actions.openDocs() },
        { label: 'Open Logs Folder', click: () => actions.openLogFolder() },
      ],
    },
  ];
}
