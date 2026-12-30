import { app, BrowserWindow, shell } from 'electron';
import type { AppGetInfoResponse, AppGetIsDevResponse, AppOpenExternalRequest, AppOpenExternalResponse, AppPendingPackageKindResponse } from '../../shared/ipc/types';
import { LINK_REFUSED_MESSAGE, safeExternalUrl } from '../platform/navigation-guard';
import { pendingPackageKind } from '../services/packages/pending-open';
import { logger } from '../utils/logger';

export async function handleAppGetInfo(
  event: Electron.IpcMainInvokeEvent
): Promise<AppGetInfoResponse> {
  return {
    version: app.getVersion(),
    name: app.getName(),
    platform: process.platform,
    fullScreen: BrowserWindow.fromWebContents(event.sender)?.isFullScreen() ?? false,
  };
}

export async function handleAppGetIsDev(): Promise<AppGetIsDevResponse> {
  return { isDev: !app.isPackaged };
}

export async function handleAppPendingPackageKind(): Promise<AppPendingPackageKindResponse> {
  try {
    return { kind: pendingPackageKind() };
  } catch {
    return { kind: null };
  }
}

export async function handleAppOpenExternal(
  _event: Electron.IpcMainInvokeEvent,
  data: AppOpenExternalRequest
): Promise<AppOpenExternalResponse> {
  try {
    const url = safeExternalUrl(data?.url);
    if (!url) {
      logger.warn('Refused to open a link');
      return { success: false, error: LINK_REFUSED_MESSAGE };
    }
    await shell.openExternal(url);
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to open URL'
    };
  }
}

export const appHandlers = {
  handleAppGetInfo,
  handleAppOpenExternal,
};
