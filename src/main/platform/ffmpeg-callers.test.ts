// Every process started by a file that works with ffmpeg or ffprobe must pass
// `env: ffmpegEnv(binary)`: without it the macOS binaries cannot load their
// libraries. The check is per call, so one fixed call cannot hide another.

import { readdirSync, readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const SRC = path.join(__dirname, '..', '..');

/** Calls in those files that start something else, by file and first argument. */
const NOT_FFMPEG: Record<string, string[]> = {
  // whisper.cpp itself, not ffmpeg.
  'main/services/whisper.ts': ['binaryPath'],
  // The Remotion CLI.
  'main/services/remotion-bundler.ts': ["'npx'"],
  // ps and PowerShell, listing render processes.
  'main/services/render-queue/lower-priority.ts': ['cmd'],
};

/** The source with comments and string contents blanked, so only code is searched. */
function maskSource(source: string): string {
  return source.replace(
    /\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g,
    (token) => token.replace(/[^\n]/g, ' '),
  );
}

/** First argument of every child_process call that does not mention ffmpegEnv(. */
function callsWithoutEnv(source: string): string[] {
  const code = maskSource(source);
  const found: string[] = [];
  const call = /(?<![\w.])(?:childProcess\.)?(?:spawn|spawnSync|execFile|execFileSync|exec|execSync)\s*\(|promisify\s*\(\s*(?:execFile|exec)\b/g;
  for (const match of code.matchAll(call)) {
    const open = code.indexOf('(', match.index);
    let depth = 0;
    let end = open;
    let comma = -1;
    for (; end < code.length; end++) {
      const ch = code[end];
      if (ch === '(' || ch === '[' || ch === '{') depth++;
      else if (ch === ')' || ch === ']' || ch === '}') depth--;
      else if (ch === ',' && depth === 1 && comma < 0) comma = end;
      if (depth === 0) break;
    }
    if (code.slice(open, end).includes('ffmpegEnv(')) continue;
    found.push(source.slice(open + 1, comma < 0 ? end : comma).trim());
  }
  return found;
}

function callerFiles(): Array<{ file: string; source: string }> {
  return readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .map((entry) => entry.split(path.sep).join('/'))
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .map((file) => ({ file, source: readFileSync(path.join(SRC, file), 'utf8') }))
    .filter(({ source }) => /['"](?:node:)?child_process['"]/.test(source) && /ff(?:mpeg|probe)/i.test(source));
}

describe('ffmpeg callers', () => {
  it('flags a process call without the helper, also next to a fixed one', () => {
    const source = [
      "spawn(ffprobePath, args); // ffmpegEnv(ffprobePath) in a comment does not count",
      "spawn(ffmpeg, ['-vf', 'scale=1:-2)'], { env: ffmpegEnv(ffmpeg) });",
      'execFile(\n  ffmpegExe,\n  args,\n  { timeout: 1 },\n  () => {},\n);',
      'const run = promisify(execFile);',
    ].join('\n');
    expect(callsWithoutEnv(source)).toEqual(['ffprobePath', 'ffmpegExe', 'execFile']);
  });

  it('ignores method calls and mentions in comments or strings', () => {
    expect(callsWithoutEnv("/(a)/.exec(line); // spawn(ffmpeg)\nconst s = 'spawn(x)';")).toEqual([]);
  });

  it('finds no caller that starts ffmpeg without the helper', () => {
    const files = callerFiles();
    // Guards against a scan that silently looks nowhere.
    expect(files.length).toBeGreaterThanOrEqual(20);
    const offenders = files.flatMap(({ file, source }) =>
      callsWithoutEnv(source)
        .filter((first) => !NOT_FFMPEG[file]?.includes(first))
        .map((first) => `${file}: ${first}`),
    );
    expect(offenders).toEqual([]);
  });
});
