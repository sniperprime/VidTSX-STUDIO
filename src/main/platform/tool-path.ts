// The PATH used to find tools the user installed. An app opened from Finder
// gets only the system folders, without Homebrew's or npm's. They go at the
// end, so whatever PATH already finds stays the one that runs.

/** What launchd gives an app; used when PATH is missing, so system tools stay findable. */
const SYSTEM_PATH = '/usr/bin:/bin:/usr/sbin:/sbin';

export function augmentToolPath(env: NodeJS.ProcessEnv, platform: NodeJS.Platform, home: string): string {
  if (platform !== 'darwin') return env.PATH ?? '';
  const current = env.PATH || SYSTEM_PATH;
  const known = new Set(current.split(':'));
  const extra = ['/opt/homebrew/bin', '/usr/local/bin', `${home}/.npm-global/bin`].filter((dir) => !known.has(dir));
  return [current, ...extra].join(':');
}
