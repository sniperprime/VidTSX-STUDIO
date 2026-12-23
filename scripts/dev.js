const { spawn } = require('child_process');
const path = require('path');

// Remove ELECTRON_RUN_AS_NODE to allow Electron to run properly
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

// Windows runs the .cmd shim, which needs a shell. macOS and Linux run the
// extensionless shim directly, so a path with spaces stays one argument.
const isWindows = process.platform === 'win32';
const binName = isWindows ? 'electron-vite.cmd' : 'electron-vite';
const electronVite = path.join(__dirname, '..', 'node_modules', '.bin', binName);

const child = spawn(electronVite, ['dev'], {
  stdio: 'inherit',
  env,
  cwd: path.join(__dirname, '..'),
  shell: isWindows
});

child.on('exit', (code) => process.exit(code || 0));
