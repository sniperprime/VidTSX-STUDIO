// Whether the app draws its own title bar: only on macOS, where the window has
// no system title bar, and not in full screen, where the window buttons are gone.
import { useEffect, useState } from 'react';
import { createRendererLogger } from '../utils/logger';

const log = createRendererLogger('Window');

export function useWindowChrome(): { showTitleBar: boolean } {
  const [platform, setPlatform] = useState<string | null>(null);
  const [fullScreen, setFullScreen] = useState(false);

  useEffect(() => {
    let live = true;
    let pushed = false;
    // Listen before asking: a change in between must not be lost.
    const off = window.api.onAppFullScreenChanged((event) => {
      pushed = true;
      setFullScreen(event.fullScreen);
    });
    const ask = async () => {
      try {
        const info = await window.api.appGetInfo();
        if (!live) return;
        setPlatform(info.platform);
        if (!pushed) setFullScreen(info.fullScreen);
      } catch (error) {
        // The safe state is no title bar: the layout Windows has.
        log.error('Could not read the window setup', error);
      }
    };
    void ask();
    return () => {
      live = false;
      off();
    };
  }, []);

  return { showTitleBar: platform === 'darwin' && !fullScreen };
}
