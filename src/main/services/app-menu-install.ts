// Puts the macOS menu in place and does what its own items ask for.
import { app, dialog, Menu, shell } from 'electron';
import { IPC } from '../../shared/ipc/channels';
import { logEngine } from '../../logging/log-engine';
import { buildAppMenuTemplate } from '../platform/app-menu';
import { showWindowAndSend } from './background';
import { getLogDir } from './log-init';

const DOCS_URL = 'https://github.com/hassancs91/VidTSX-STUDIO/blob/main/docs/README.md';

const log = logEngine.createLogger('AppMenu');

async function openDocs(): Promise<void> {
  try {
    await shell.openExternal(DOCS_URL);
  } catch (err) {
    log.error('Could not open the documentation', err);
    dialog.showErrorBox('Could not open the documentation', 'Check your web browser and try again.');
  }
}

async function openLogFolder(): Promise<void> {
  // openPath answers with the problem instead of throwing.
  const problem = await shell.openPath(getLogDir());
  if (!problem) return;
  log.error('Could not open the logs folder', new Error(problem));
  dialog.showErrorBox('Could not open the logs folder', 'Restart VidTSX Studio and try again.');
}

export function installAppMenu(): void {
  const template = buildAppMenuTemplate(
    process.platform,
    {
      openSettings: () => showWindowAndSend(IPC.APP_OPEN_SETTINGS, undefined),
      openDocs: () => void openDocs(),
      openLogFolder: () => void openLogFolder(),
    },
    !app.isPackaged,
  );
  if (template) Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
