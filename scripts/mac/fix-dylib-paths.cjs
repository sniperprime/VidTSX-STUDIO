// Makes the packaged ffmpeg, ffprobe and Remotion compositor find their
// libraries by themselves. Remotion names them by bare file name
// (libavcodec.dylib), which macOS finds only through DYLD_LIBRARY_PATH, and a
// signed app with the hardened runtime drops that variable. Each bare name
// becomes @loader_path/<name>: "the folder of the file that asks".
// Called by scripts/after-pack-check.cjs, before the app is signed.

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const PROGRAMS = ['ffmpeg', 'ffprobe', 'remotion'];

/** Library names in `otool -L` or `otool -D` output. */
function libraryNames(output) {
  // The lines naming the file itself end with a colon; `otool -D` does not indent the name.
  return output
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.endsWith(':'))
    .map((line) => line.replace(/ \(compatibility version .*$/, ''));
}

/** Runs an Xcode command line tool and gives back what it printed. */
function runTool(tool, args) {
  return execFileSync(tool, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

/** Libraries `file` asks for by bare name. A library lists its own name too, which is not a request. */
function bareReferences(file, run) {
  const own = new Set(libraryNames(run('otool', ['-D', file])));
  return libraryNames(run('otool', ['-L', file])).filter((name) => !name.includes('/') && !own.has(name));
}

/** Rewrites every bare library name in the compositor folder. Returns how many files changed. */
function fixDylibPaths(dir, run = runTool) {
  const names = fs.readdirSync(dir);
  let changed = 0;
  for (const name of names.filter((n) => PROGRAMS.includes(n) || n.endsWith('.dylib'))) {
    const file = path.join(dir, name);
    const bare = bareReferences(file, run);
    if (bare.length === 0) continue;
    const absent = bare.filter((library) => !names.includes(library));
    if (absent.length > 0) throw new Error(`fix-dylib-paths: ${name} needs ${absent.join(', ')}, not in its folder`);
    run('install_name_tool', [...bare.flatMap((library) => ['-change', library, `@loader_path/${library}`]), file]);
    // The change breaks the signature, and Apple Silicon kills a program with a broken one.
    run('codesign', ['-f', '-s', '-', file]);
    const left = bareReferences(file, run);
    if (left.length > 0) throw new Error(`fix-dylib-paths: ${name} still asks for ${left.join(', ')} by bare name`);
    changed += 1;
  }
  return changed;
}

module.exports = { fixDylibPaths };
