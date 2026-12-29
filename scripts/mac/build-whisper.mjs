// Builds whisper-cli (arm64, Metal) from a pinned whisper.cpp release, which ships no Mac CLI.
// Needs git, cmake and the Xcode Command Line Tools. Run: node scripts/mac/build-whisper.mjs
// Add --keep to keep the source and build folders. The result is build/whisper-mac-arm64/whisper,
// which is git-ignored and not packaged.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const WHISPER_SOURCE = {
  repo: 'https://github.com/ggml-org/whisper.cpp.git',
  // Keep in step with WHISPER_RELEASE_TAG in src/main/services/whisper.ts.
  tag: 'v1.8.3',
  commit: '2eeeba56e9edd762b4b38467bab96c2517163158',
};

// The last accepted build. Another clang or SDK version gives other bytes, so all of them are
// recorded together. An SDK older than 15 leaves out ggml's Metal residency sets.
export const RECORDED_BUILD = {
  sha256: '8be223b11fbf2215cad115be8b2616a0052405448bae5b383aec92e093fde46f',
  size: 2946600,
  clang: 'Apple clang version 15.0.0 (clang-1500.1.0.2.5)',
  sdk: '14.2',
};

const MIN_MACOS = '15.0';
const SYSTEM_PREFIXES = ['/usr/lib/', '/System/Library/'];

export function requireMac(platform, arch) {
  if (platform !== 'darwin' || arch !== 'arm64') {
    throw new Error('This script only runs on an Apple Silicon Mac.');
  }
}

export function requireTools(canRun) {
  const missing = ['git', 'cmake', 'clang'].filter((tool) => !canRun(tool));
  if (missing.length > 0) throw new Error(`Missing build tools: ${missing.join(', ')}.`);
}

export function requireCommit(actual) {
  if (actual !== WHISPER_SOURCE.commit) {
    throw new Error(`Tag ${WHISPER_SOURCE.tag} is at ${actual}, not ${WHISPER_SOURCE.commit}. Stopping.`);
  }
}

export function cmakeArgs(workDir) {
  // Without the prefix map, assert messages carry this computer's folder names.
  const prefixMap = `-ffile-prefix-map=${workDir}=.`;
  return [
    '-S', path.join(workDir, 'src'),
    '-B', path.join(workDir, 'build'),
    '-DCMAKE_BUILD_TYPE=Release',
    '-DGGML_METAL=ON',
    '-DGGML_METAL_EMBED_LIBRARY=ON',
    '-DBUILD_SHARED_LIBS=OFF',
    '-DCMAKE_OSX_ARCHITECTURES=arm64',
    `-DCMAKE_OSX_DEPLOYMENT_TARGET=${MIN_MACOS}`,
    // ON would tune for this Mac's chip and can crash on an older Apple chip.
    '-DGGML_NATIVE=OFF',
    // A Homebrew libomp or ccache must not change the result.
    '-DGGML_OPENMP=OFF',
    '-DGGML_CCACHE=OFF',
    '-DWHISPER_BUILD_EXAMPLES=ON',
    '-DWHISPER_BUILD_TESTS=OFF',
    '-DWHISPER_BUILD_SERVER=OFF',
    `-DCMAKE_C_FLAGS=${prefixMap}`,
    `-DCMAKE_CXX_FLAGS=${prefixMap}`,
  ];
}

export function outsideLibraries(otoolOutput) {
  return otoolOutput
    .split('\n')
    .slice(1)
    .map((line) => line.trim().split(' (')[0])
    .filter((name) => name && !SYSTEM_PREFIXES.some((prefix) => name.startsWith(prefix)));
}

export function requireMinimumMacos(vtoolOutput) {
  const found = /minos\s+(\d+(?:\.\d+)*)/.exec(vtoolOutput)?.[1];
  if (!found) throw new Error('The binary does not say which macOS it needs.');
  if (found.localeCompare(MIN_MACOS, 'en', { numeric: true }) > 0) {
    throw new Error(`The binary needs macOS ${found}, above ${MIN_MACOS}.`);
  }
  return found;
}

export function requireNoLocalPaths(binary, folders) {
  if (folders.some((folder) => binary.includes(folder))) {
    throw new Error('The binary contains a folder path from this computer.');
  }
}

export function compareWithRecorded(build, recorded) {
  if (!recorded) return 'Nothing is recorded yet. Copy these values into RECORDED_BUILD.';
  if (build.sha256 === recorded.sha256) return 'Same as the recorded build.';
  const changed = ['clang', 'sdk'].filter((key) => build[key] !== recorded[key]);
  return changed.length > 0
    ? `Differs from the recorded build. This computer has another ${changed.join(' and ')} version.`
    : 'Differs from the recorded build with the same tools. Do not ship it before you know why.';
}

function read(command, args) {
  return execFileSync(command, args, { encoding: 'utf8' }).trim();
}

function show(command, args) {
  execFileSync(command, args, { stdio: 'inherit', env: { ...process.env, ZERO_AR_DATE: '1' } });
}

function canRun(tool) {
  try {
    execFileSync(tool, ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function buildIn(workDir, outputPath) {
  const sourceDir = path.join(workDir, 'src');
  show('git', [
    '-c', 'advice.detachedHead=false',
    'clone', '--depth', '1', '--branch', WHISPER_SOURCE.tag, WHISPER_SOURCE.repo, sourceDir,
  ]);
  requireCommit(read('git', ['-C', sourceDir, 'rev-parse', 'HEAD']));

  show('cmake', cmakeArgs(workDir));
  show('cmake', [
    '--build', path.join(workDir, 'build'),
    '--target', 'whisper-cli',
    '--parallel', String(os.availableParallelism()),
  ]);

  const built = path.join(workDir, 'build', 'bin', 'whisper-cli');
  const archs = read('lipo', ['-archs', built]);
  if (archs !== 'arm64') throw new Error(`The binary is ${archs}, not arm64.`);
  const outside = outsideLibraries(read('otool', ['-L', built]));
  if (outside.length > 0) throw new Error(`The binary needs libraries outside macOS: ${outside.join(', ')}.`);
  requireMinimumMacos(read('vtool', ['-show-build', built]));
  const binary = fs.readFileSync(built);
  requireNoLocalPaths(binary, [workDir, os.homedir()]);
  execFileSync(built, ['--help'], { stdio: 'ignore' });

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.copyFileSync(built, outputPath);
  fs.chmodSync(outputPath, 0o755);
  return {
    sha256: createHash('sha256').update(binary).digest('hex'),
    size: binary.length,
    clang: read('clang', ['--version']).split('\n')[0],
    sdk: read('xcrun', ['--show-sdk-version']),
  };
}

function main() {
  requireMac(process.platform, process.arch);
  requireTools(canRun);
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const outputPath = path.join(root, 'build', 'whisper-mac-arm64', 'whisper');
  // Outside this repo, so ggml's "git rev-parse" reads whisper.cpp and not the app.
  const workDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'whisper-build-')));
  const keep = process.argv.includes('--keep');
  try {
    const build = buildIn(workDir, outputPath);
    console.log(`\nBuilt ${path.relative(root, outputPath)}`);
    console.log(JSON.stringify(build, null, 2));
    console.log(compareWithRecorded(build, RECORDED_BUILD));
  } finally {
    if (keep) console.log(`Kept ${workDir}`);
    else fs.rmSync(workDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
