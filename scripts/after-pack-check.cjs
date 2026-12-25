// electron-builder `afterPack` (electron-builder.yml): every package of the TSX
// builder's library set, and everything it pulls in, must sit in
// app.asar.unpacked, or `check` cannot bundle a piece in the installed app
// (esbuild cannot read app.asar; see scripts/builder-unpack.mjs). Checked by
// name@version at any depth: electron-builder hoists differently from npm's dev
// layout. A folder electron-builder drops from every package (examples, test…)
// must be there too when the package's `exports` points into it
// (scripts/node-module-file.cjs keeps three/examples). Runs before the installer
// is made, so a miss fails the build instead of shipping.

const fs = require('node:fs');
const path = require('node:path');
const { fixDylibPaths } = require('./mac/fix-dylib-paths.cjs');

function resourcesDir(context) {
  if (context.electronPlatformName === 'darwin') {
    return path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`, 'Contents', 'Resources');
  }
  return path.join(context.appOutDir, 'resources');
}

module.exports = async function afterPackCheck(context) {
  const { builderLibraryClosure, installedPackages } = await import('./builder-unpack.mjs');
  const { packages } = builderLibraryClosure(context.packager.projectDir);
  const unpacked = installedPackages(path.join(resourcesDir(context), 'app.asar.unpacked', 'node_modules'));
  const problems = [];
  for (const p of packages) {
    const id = `${p.name}@${p.version}`;
    const dirs = unpacked.get(id);
    if (!dirs) {
      problems.push(`${id} is not unpacked (run node scripts/builder-unpack.mjs --write)`);
      continue;
    }
    for (const folder of p.needs) {
      if (!dirs.every((dir) => fs.existsSync(path.join(dir, folder)))) {
        problems.push(`${id} lost its ${folder}/ folder, which its exports point into (keep it in scripts/node-module-file.cjs)`);
      }
    }
  }
  if (problems.length > 0) {
    throw new Error(`after-pack-check: ${problems.length} builder-library problem(s): ${problems.join('; ')}`);
  }
  console.log(`after-pack-check: ok, ${packages.length} builder-library packages unpacked`);
  await checkEmbeddingRuntime(context);
  checkEsbuildPair(context);
  checkDarwinBinaries(context);
  fixCompositorLibraries(context);
};

function filesUnder(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(full, base) : [path.relative(base, full).replace(/\\/g, '/')];
  });
}

// Library search's Smart mode (bug L2): transformers.js + onnxruntime-node + sharp must ship,
// their .node bindings unpacked, and onnxruntime-web (never loaded) left out.
async function checkEmbeddingRuntime(context) {
  const { embeddingRuntimeProblems } = await import('./embedding-runtime-check.mjs');
  const { listPackage } = require('@electron/asar');
  const resources = resourcesDir(context);
  const asarFiles = listPackage(path.join(resources, 'app.asar'), { isPack: false });
  const unpackedFiles = filesUnder(path.join(resources, 'app.asar.unpacked'));
  const arch = { 0: 'ia32', 1: 'x64', 2: 'armv7l', 3: 'arm64', 4: 'universal' }[context.arch] ?? String(context.arch);
  const problems = embeddingRuntimeProblems({ asarFiles, unpackedFiles, platform: context.electronPlatformName, arch });
  if (problems.length > 0) {
    throw new Error(`after-pack-check: ${problems.length} embedding-runtime problem(s): ${problems.join('; ')}`);
  }
  console.log('after-pack-check: ok, library-search embedding runtime ships (transformers + onnxruntime-node + sharp)');
}

// T140: the main bundle points ESBUILD_BINARY_PATH at the unpacked
// @esbuild/<platform>-<arch> binary by name, so the esbuild JS main loads and
// that binary must be one version ("Host version ... does not match binary").
function checkEsbuildPair(context) {
  const platform = context.electronPlatformName;
  if (platform !== 'win32' && platform !== 'darwin') return;
  const arch = { 0: 'ia32', 1: 'x64', 3: 'arm64' }[context.arch] ?? String(context.arch);
  const modules = path.join(resourcesDir(context), 'app.asar.unpacked', 'node_modules');
  const versionOf = (dir) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(modules, dir, 'package.json'), 'utf8')).version;
    } catch {
      return undefined;
    }
  };
  const host = versionOf('esbuild');
  const binary = versionOf(path.join('@esbuild', `${platform}-${arch}`));
  if (!host || host !== binary) {
    throw new Error(`after-pack-check: esbuild ${host ?? 'missing'} ships with @esbuild/${platform}-${arch} ${binary ?? 'missing'}; they must be one version (T140)`);
  }
  console.log(`after-pack-check: ok, esbuild ${host} ships with its own ${platform}-${arch} binary`);
}

const COMPOSITOR = 'node_modules/@remotion/compositor-darwin-arm64';

// Programs the Mac app starts: they must be real files with the executable bit.
const DARWIN_PROGRAMS = [
  'node_modules/@esbuild/darwin-arm64/bin/esbuild',
  `${COMPOSITOR}/ffmpeg`,
  `${COMPOSITOR}/ffprobe`,
  `${COMPOSITOR}/remotion`,
  'node_modules/@anthropic-ai/claude-agent-sdk-darwin-arm64/claude',
];

// Libraries the OS loader opens: they must be real files.
const DARWIN_LIBRARIES = [
  ...['avcodec', 'avdevice', 'avfilter', 'avformat', 'avutil', 'swresample', 'swscale'].map((name) => `${COMPOSITOR}/lib${name}.dylib`),
  'node_modules/better-sqlite3/build/Release/better_sqlite3.node',
  'node_modules/onnxruntime-node/bin/napi-v6/darwin/arm64/onnxruntime_binding.node',
  'node_modules/@rspack/binding-darwin-arm64/rspack.darwin-arm64.node',
];

// sharp puts its version in the file name.
const SHARP_BINDING = /^node_modules\/@img\/sharp-darwin-arm64\/lib\/[^/]+\.node$/;

/** Problems in a darwin-arm64 app.asar.unpacked, given each file's mode by relative path (forward slashes). */
function darwinBinaryProblems(modes) {
  const problems = [];
  for (const file of [...DARWIN_PROGRAMS, ...DARWIN_LIBRARIES]) {
    if (!modes.has(file)) problems.push(`${file} is missing from app.asar.unpacked`);
  }
  for (const file of DARWIN_PROGRAMS) {
    if (modes.has(file) && (modes.get(file) & 0o111) !== 0o111) problems.push(`${file} is not executable`);
  }
  if (![...modes.keys()].some((file) => SHARP_BINDING.test(file))) {
    problems.push('@img/sharp-darwin-arm64 has no .node binding in app.asar.unpacked');
  }
  return problems;
}

function checkDarwinBinaries(context) {
  if (context.electronPlatformName !== 'darwin') return;
  const unpacked = path.join(resourcesDir(context), 'app.asar.unpacked');
  const modes = new Map(filesUnder(unpacked).map((file) => [file, fs.statSync(path.join(unpacked, file)).mode]));
  const problems = darwinBinaryProblems(modes);
  if (problems.length > 0) {
    throw new Error(`after-pack-check: ${problems.length} darwin-arm64 binary problem(s): ${problems.join('; ')}`);
  }
  console.log('after-pack-check: ok, darwin-arm64 binaries unpacked and executable');
}

// Changes the package, unlike the checks above: it must run before the app is signed.
function fixCompositorLibraries(context, fix = fixDylibPaths) {
  if (context.electronPlatformName !== 'darwin') return;
  const changed = fix(path.join(resourcesDir(context), 'app.asar.unpacked', COMPOSITOR));
  console.log(`after-pack-check: ok, ${changed} compositor file(s) now find their libraries by @loader_path`);
}

module.exports.fixCompositorLibraries = fixCompositorLibraries;
module.exports.darwinBinaryProblems = darwinBinaryProblems;
module.exports.checkEsbuildPair = checkEsbuildPair;
