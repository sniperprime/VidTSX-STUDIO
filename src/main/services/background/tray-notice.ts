// The "still running in the tray" notice (T24): shown on the first close to
// the tray, never again on this profile. The notifier is injected for tests.

import { forPlatform } from '../../../shared/platform-words';
import { shouldShowTrayNotice } from './close-decision';

export function stillRunningNotice(platform: NodeJS.Platform): { title: string; body: string } {
  return {
    title: 'VidTSX Studio is still running',
    body: forPlatform(
      'Renders keep going. Open or quit the app from its icon near the clock.',
      'Renders keep going. Open or quit the app from its icon in the menu bar.',
      platform,
    ),
  };
}

export interface TrayNoticeDeps {
  flag: { shown(): boolean; markShown(): void };
  /** Shows the notification; false when the system cannot show one. */
  notify(): boolean;
  log: { info(msg: string): void; error(msg: string, err?: unknown): void };
}

/** Returns a function that shows the notice once; it reports whether it showed it now. */
export function createTrayNotice(deps: TrayNoticeDeps): () => boolean {
  return () => {
    try {
      if (!shouldShowTrayNotice('hide', deps.flag.shown())) return false;
      deps.flag.markShown();
    } catch (err) {
      deps.log.error('Could not read the tray notice flag; no notice shown', err);
      return false;
    }
    try {
      if (deps.notify()) return true;
      deps.log.info('Notifications are not supported here; the tray notice was skipped');
    } catch (err) {
      deps.log.error('Could not show the tray notice', err);
    }
    return false;
  };
}
