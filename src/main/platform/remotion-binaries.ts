/** Folder name of the `@remotion/compositor-*` package for a target, or null when the app is not built for it. */
export function remotionCompositorPackage(platform: NodeJS.Platform, arch: string): string | null {
  if (platform === 'win32' && arch === 'x64') return 'compositor-win32-x64-msvc';
  if (platform === 'darwin' && arch === 'arm64') return 'compositor-darwin-arm64';
  return null;
}
