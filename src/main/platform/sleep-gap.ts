// A Mac that slept wakes with hours on the clock and nothing done in them. A
// watchdog that sees one of its own checks come this late takes it for sleep
// and starts counting again. Only macOS: Windows behaves as before.

const SLEPT_AFTER_MS = 60_000;

export function sleptAfterMs(platform: NodeJS.Platform): number | undefined {
  return platform === 'darwin' ? SLEPT_AFTER_MS : undefined;
}
