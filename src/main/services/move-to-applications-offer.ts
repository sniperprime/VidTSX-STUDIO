// Gives platform/move-to-applications.ts the real dialog, settings store and
// Electron move.

import { app, dialog } from 'electron';
import { logEngine } from '../../logging/log-engine';
import { offerMove } from '../platform/move-to-applications';
import { getValue, setValue } from './settings-db';

const ASKED_KEY = 'macMoveToApplicationsAsked';

/** True when the app was moved and is about to restart. */
export function offerMoveToApplications(): Promise<boolean> {
  return offerMove({
    platform: process.platform,
    isPackaged: app.isPackaged,
    inApplications: () => app.isInApplicationsFolder(),
    alreadyAsked: () => getValue<unknown>(ASKED_KEY) === true,
    markAsked: () => setValue(ASKED_KEY, true),
    ask: async () => {
      const result = await dialog.showMessageBox({
        type: 'question',
        title: 'VidTSX Studio',
        message: 'Move VidTSX Studio to the Applications folder?',
        detail: 'The app restarts from there. A copy already in that folder goes to the Trash.',
        buttons: ['Move to Applications', 'Not now'],
        defaultId: 0,
        cancelId: 1,
      });
      return result.response === 0;
    },
    move: () => app.moveToApplicationsFolder(),
    tellFailed: async () => {
      await dialog.showMessageBox({
        type: 'warning',
        title: 'VidTSX Studio',
        message: 'VidTSX Studio could not be moved.',
        detail: 'Drag it into the Applications folder yourself.',
        buttons: ['OK'],
      });
    },
    logError: (message, err) => logEngine.error('MoveToApplications', message, err),
  });
}
