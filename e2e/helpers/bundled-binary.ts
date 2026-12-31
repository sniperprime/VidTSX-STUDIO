// Remotion's own ffmpeg / ffprobe for this computer, as the app tests run them.
// On macOS their libraries are found only through the environment the app
// itself gives them (platform/ffmpeg-env).
import { join } from 'node:path';
import { ffmpegEnv } from '../../src/main/platform/ffmpeg-env';

const COMPOSITOR = process.platform === 'darwin' ? `compositor-darwin-${process.arch}` : 'compositor-win32-x64-msvc';

export interface BundledBinary {
  path: string;
  /** Undefined where the child can simply inherit the environment. */
  env: NodeJS.ProcessEnv | undefined;
}

export function bundledBinary(name: 'ffmpeg' | 'ffprobe'): BundledBinary {
  const file = process.platform === 'win32' ? `${name}.exe` : name;
  const path = join(process.cwd(), 'node_modules', '@remotion', COMPOSITOR, file);
  return { path, env: ffmpegEnv(path) };
}
