// webpack's `resolve.roots` for a render bundle. By default webpack looks a
// request starting with "/" up under the bundle root first. On macOS every
// absolute path starts with "/", and in a packaged app the joined path runs
// through app.asar: Electron answers "Invalid package" instead of "not found"
// and the bundle fails. An empty list turns that lookup off. Elsewhere the
// answer is undefined: webpack keeps its default.

export function webpackResolveRoots(platform: NodeJS.Platform = process.platform): string[] | undefined {
  if (platform !== 'darwin') return undefined;
  return [];
}
