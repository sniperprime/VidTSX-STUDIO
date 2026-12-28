// Which features can work on this computer. The one source of truth for the
// screens: they disable what is listed as unavailable instead of letting it
// fail. Only macOS holds features back; other platforms report all of them.

import type { Capability, CapabilityId } from '../../shared/ipc/types';

export const UNAVAILABLE_ON_MAC = 'Not available on Mac yet.';

export interface CapabilityFacts {
  platform: NodeJS.Platform;
  /** Whether a whisper.cpp binary is on disk (macOS has no download for one yet). */
  whisperInstalled: boolean;
}

export function getCapabilities({ platform, whisperInstalled }: CapabilityFacts): Record<CapabilityId, Capability> {
  const mac = platform === 'darwin';
  /** Works on macOS only when `onMac` says so; works everywhere else. */
  const gate = (onMac: boolean): Capability =>
    !mac || onMac ? { available: true } : { available: false, reason: UNAVAILABLE_ON_MAC };
  return {
    whisper: gate(whisperInstalled),
    sdCli: gate(false),
    aiRuntime: gate(false),
    ffmpegFull: gate(false),
    codexCli: gate(true),
    agyCli: gate(false),
    claudeSignIn: gate(false),
    startAtLogin: gate(false),
    autoUpdate: gate(false),
  };
}
