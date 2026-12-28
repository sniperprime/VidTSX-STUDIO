import { useCapability } from '@shared/hooks/useCapabilities';
import { useSdCliRuntime } from './useSdCliRuntime';

/** True when a local image or video model would be of no use here: the engine
 *  cannot be installed and none is on disk. */
export function useEngineDownloadsBlocked(): boolean {
  const gate = useCapability('sdCli');
  const { installed } = useSdCliRuntime();
  return !gate.available && !installed;
}
