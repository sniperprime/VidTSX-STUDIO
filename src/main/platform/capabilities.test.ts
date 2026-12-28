import { describe, expect, it } from 'vitest';
import { UNAVAILABLE_ON_MAC, getCapabilities } from './capabilities';

const missing = { available: false, reason: UNAVAILABLE_ON_MAC };

describe('getCapabilities', () => {
  it('marks what macOS cannot do yet, each with a reason', () => {
    expect(getCapabilities({ platform: 'darwin', whisperInstalled: false })).toEqual({
      whisper: missing,
      sdCli: missing,
      aiRuntime: missing,
      ffmpegFull: missing,
      codexCli: { available: true },
      agyCli: missing,
      claudeSignIn: missing,
      startAtLogin: missing,
      autoUpdate: missing,
    });
  });

  it('offers transcription on macOS once the whisper binary is there', () => {
    expect(getCapabilities({ platform: 'darwin', whisperInstalled: true }).whisper).toEqual({ available: true });
  });

  it('reports everything available on Windows, installed or not', () => {
    const all = Object.values(getCapabilities({ platform: 'win32', whisperInstalled: false }));
    expect(all).toHaveLength(9);
    expect(all).toEqual(all.map(() => ({ available: true })));
  });
});
