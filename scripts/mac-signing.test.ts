// What the signed Mac app is allowed to do, and what the build signs.
// Reads the two files as text, so this also runs on Windows.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ENTITLEMENTS = 'resources/entitlements.mac.plist';

function read(file: string): string {
  return fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\r\n/g, '\n');
}

/** The lines under `mac:` in electron-builder.yml, up to the next top level key. */
function macSection(): string {
  const lines = read('electron-builder.yml').split('\n');
  const start = lines.indexOf('mac:');
  const length = lines.slice(start + 1).findIndex((line) => /^\S/.test(line) && !line.startsWith('#'));
  return lines.slice(start + 1, length < 0 ? undefined : start + 1 + length).join('\n');
}

/** The patterns of files the signer leaves as they are. */
function signIgnore(): RegExp[] {
  const block = /\n {2}signIgnore:\n((?: {4}- .*\n?)+)/.exec(macSection())?.[1] ?? '';
  return [...block.matchAll(/- "(.+)"/g)].map((match) => new RegExp(match[1]));
}

describe('mac entitlements', () => {
  const lines = read(ENTITLEMENTS).split('\n').map((line) => line.trim());

  it('asks for the JIT and nothing else', () => {
    const keys = lines.flatMap((line) => /<key>(.+)<\/key>/.exec(line)?.[1] ?? []);
    expect(keys).toEqual(['com.apple.security.cs.allow-jit']);
  });

  it('gives a written reason above every key', () => {
    const unexplained = lines.filter((line, i) => line.startsWith('<key>') && !lines[i - 1].endsWith('-->'));
    expect(unexplained).toEqual([]);
  });
});

describe('mac signing settings', () => {
  it('signs the app and what it starts with the hardened runtime and those entitlements', () => {
    const mac = macSection();
    expect(mac).toContain('\n  hardenedRuntime: true\n');
    expect(mac).toContain(`\n  entitlements: ${ENTITLEMENTS}\n`);
    expect(mac).toContain(`\n  entitlementsInherit: ${ENTITLEMENTS}\n`);
  });

  it('builds for Apple Silicon only, on macOS 15 or later', () => {
    const mac = macSection();
    expect(mac.match(/arch: \[.*\]/g)).toEqual(['arch: [arm64]', 'arch: [arm64]']);
    expect(mac).toContain("\n  minimumSystemVersion: '15.0'\n");
  });

  it('keeps the signature Claude ships with, and signs every other program', () => {
    const ignored = (file: string): boolean => signIgnore().some((pattern) => pattern.test(file));
    const modules = '/A.app/Contents/Resources/app.asar.unpacked/node_modules';
    expect(ignored(`${modules}/@anthropic-ai/claude-agent-sdk-darwin-arm64/claude`)).toBe(true);
    for (const program of ['ffmpeg', 'ffprobe', 'remotion']) {
      expect(ignored(`${modules}/@remotion/compositor-darwin-arm64/${program}`)).toBe(false);
    }
    expect(ignored(`${modules}/@esbuild/darwin-arm64/bin/esbuild`)).toBe(false);
  });

  it('names no signing account in the public config', () => {
    expect(macSection()).not.toMatch(/^\s*(identity|teamId|provisioningProfile|cscLink|cscKeyPassword):/m);
  });
});
