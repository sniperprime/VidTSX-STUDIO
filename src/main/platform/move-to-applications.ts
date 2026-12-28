// The once-only offer to move the Mac app into the Applications folder (an app
// run from the disk image or from Downloads cannot update itself). Electron and
// the settings store come in as arguments: services/move-to-applications-offer.ts
// passes the real ones.

export interface MoveOfferDeps {
  platform: NodeJS.Platform;
  isPackaged: boolean;
  inApplications: boolean;
  alreadyAsked: boolean;
}

export function shouldOfferMove(deps: MoveOfferDeps): boolean {
  return deps.platform === 'darwin' && deps.isPackaged && !deps.inApplications && !deps.alreadyAsked;
}

export interface MoveDeps {
  platform: NodeJS.Platform;
  isPackaged: boolean;
  /** Read only on a packaged Mac app: Electron has no such call elsewhere. */
  inApplications: () => boolean;
  alreadyAsked: () => boolean;
  markAsked: () => void;
  /** True when the user chooses to move. */
  ask: () => Promise<boolean>;
  /** False when the user cancels the system prompt; throws when the copy fails. */
  move: () => boolean;
  tellFailed: () => Promise<void>;
  logError: (message: string, err: unknown) => void;
}

/** True when the app was moved and is about to restart: stop starting up.
 *  Never throws, so a problem here never keeps the app from opening. */
export async function offerMove(deps: MoveDeps): Promise<boolean> {
  const { platform, isPackaged } = deps;
  if (platform !== 'darwin' || !isPackaged) return false;
  try {
    const offer = shouldOfferMove({
      platform,
      isPackaged,
      inApplications: deps.inApplications(),
      alreadyAsked: deps.alreadyAsked(),
    });
    if (!offer) return false;
    const wanted = await deps.ask();
    // Saved before moving: a move that works quits the app.
    deps.markAsked();
    if (!wanted) return false;
  } catch (err) {
    deps.logError('Could not offer to move the app to Applications', err);
    return false;
  }
  try {
    return deps.move();
  } catch (err) {
    deps.logError('Could not move the app to Applications', err);
    await deps.tellFailed().catch((e: unknown) => deps.logError('Could not show the move failure', e));
    return false;
  }
}
