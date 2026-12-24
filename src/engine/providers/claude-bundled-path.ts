/**
 * Where the Agent SDK's own Claude Code binary sits, relative to the folder
 * that holds `node_modules` (the app root in dev, `app.asar.unpacked` in a
 * packaged build), or null for a target the app is not built for. The app only
 * ever runs this copy (claude-provider.ts) and the in-app sign-in launches the
 * same one (claude-sign-in.ts).
 */
export function bundledClaudeSegments(platform: NodeJS.Platform, arch: string): readonly string[] | null {
  if (platform === 'win32' && arch === 'x64') {
    return ['node_modules', '@anthropic-ai', 'claude-agent-sdk-win32-x64', 'claude.exe'];
  }
  if (platform === 'darwin' && arch === 'arm64') {
    return ['node_modules', '@anthropic-ai', 'claude-agent-sdk-darwin-arm64', 'claude'];
  }
  return null;
}
