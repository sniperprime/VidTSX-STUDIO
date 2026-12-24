// The environment an ffmpeg / ffprobe child needs. Remotion's macOS binaries
// name their libraries by bare file name (libavdevice.dylib), so dyld finds
// them only when told the folder. Elsewhere the answer is undefined, which
// spawn and execFile read as "inherit": nothing changes there.

import path from 'path';

export function ffmpegEnv(
  binaryPath: string,
  platform: NodeJS.Platform = process.platform,
  base: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv | undefined {
  if (platform !== 'darwin') return undefined;
  return { ...base, DYLD_LIBRARY_PATH: path.posix.dirname(binaryPath) };
}
