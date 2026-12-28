import { getCapabilities } from '../platform/capabilities';
import { isWhisperInstalled } from '../services/whisper';
import { logEngine } from '../../logging/log-engine';
import type { AppGetCapabilitiesResponse } from '../../shared/ipc/types';

const log = logEngine.createLogger('CapabilitiesIpc');

export async function handleAppGetCapabilities(): Promise<AppGetCapabilitiesResponse> {
  try {
    const { platform, arch } = process;
    return {
      success: true,
      platform,
      arch,
      capabilities: getCapabilities({ platform, whisperInstalled: isWhisperInstalled() }),
    };
  } catch (err) {
    log.error('Could not read the capabilities', err);
    return { success: false, error: 'Could not check which features are available.' };
  }
}
