// Where Remotion keeps the browser it downloads for renders. Remotion works it
// out from the working folder, and an app opened from Finder starts in "/",
// which cannot be written. So the packaged Mac app moves to its data folder;
// child and utility processes started later inherit that folder.

export interface RenderBrowserCwdDeps {
  platform: NodeJS.Platform;
  isPackaged: boolean;
  userData: string;
  mkdir(dir: string): void;
  chdir(dir: string): void;
}

/** True when the working folder was moved. A failure is logged and never stops the app opening. */
export function applyRenderBrowserCwd(deps: RenderBrowserCwdDeps): boolean {
  if (deps.platform !== 'darwin' || !deps.isPackaged) return false;
  try {
    deps.mkdir(deps.userData);
    deps.chdir(deps.userData);
    return true;
  } catch (err) {
    // eslint-disable-next-line no-console -- runs before the logging engine is initialized
    console.error('[VidTSX] Could not move to the app data folder; the render browser may not download.', err);
    return false;
  }
}
