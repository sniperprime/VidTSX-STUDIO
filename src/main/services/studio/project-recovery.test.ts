// AC-009.11: the app is killed while it saves. The project still opens with the
// last complete autosave, and the database still opens whole. Real files; the
// kill in the middle of a write is played by a write that stops halfway.

import { spawn } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ app: { getPath: () => os.tmpdir(), isPackaged: false }, shell: { trashItem: async () => {} } }));
vi.mock('../settings', () => ({ getStudioProjectsRoot: async () => os.tmpdir() }));

import { STUDIO_SCHEMA_VERSION, type StudioProject } from '../../../shared/types/studio';
import { createProjectWriter, nodeProjectFs, type ProjectFs } from './project-writer';

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const project = (name: string): StudioProject => ({
  schemaVersion: STUDIO_SCHEMA_VERSION,
  id: 'p1',
  name,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  settings: { width: 1920, height: 1080, fps: 60, agent: {} },
  assets: [],
  timeline: { tracks: [] },
  proposals: [],
  shots: [],
});

let tmp: string;
let dir: string;
beforeAll(async () => { tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'vidtsx-recover-')); });
afterAll(() => fs.rm(tmp, { recursive: true, force: true }));
beforeEach(async () => { dir = await fs.mkdtemp(path.join(tmp, 'p1-')); });

const writer = (pfs: ProjectFs = nodeProjectFs) => createProjectWriter({ fs: pfs, projectDir: async () => dir, log });
const tick = () => new Promise((resolve) => setTimeout(resolve, 10));
const killed = () => new Error('the app was killed');

/** A save that the kill stops: `keep` of the text lands, and no rename follows. */
async function saveAndDie(name: string, keep: (text: string) => string): Promise<void> {
  const dying = writer({ ...nodeProjectFs, writeFile: async (file, data) => { await nodeProjectFs.writeFile(file, keep(data)); throw killed(); } });
  await dying.load('p1');
  await tick();
  await expect(dying.save(project(name))).rejects.toThrow('killed');
}

describe('opening a project after a kill during a save', () => {
  it('keeps the last complete autosave when the new one was half written', async () => {
    await writer().save(project('first'));
    await saveAndDie('second', (text) => text.slice(0, text.length / 2));
    expect((await writer().load('p1')).project.name).toBe('first');
    expect((await fs.readdir(dir)).some((f) => f.startsWith('project.json.tmp.ignored-'))).toBe(true);
  });

  it('takes the new autosave when it was written whole and only the rename was lost', async () => {
    await writer().save(project('first'));
    await saveAndDie('second', (text) => text);
    const opened = await writer().load('p1');
    expect(opened.project.name).toBe('second');
    expect(opened.recovered).toBe(true);
  });
});

// The app's databases run in WAL with synchronous NORMAL. node:sqlite stands in
// for better-sqlite3, which is built for Electron and does not load here.
const WRITER = `
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.argv[1]);
db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; CREATE TABLE IF NOT EXISTS t (n INTEGER, pad TEXT)');
const insert = db.prepare('INSERT INTO t VALUES (?, ?)');
for (let n = 1; ; n++) {
  db.exec('BEGIN'); for (let i = 0; i < 50; i++) insert.run(n, 'x'.repeat(500)); db.exec('COMMIT');
  require('fs').writeSync(1, n + '\\n');
}`;

describe('a database whose writer is killed', () => {
  it('opens whole, with every committed row and no half transaction', async () => {
    const file = path.join(dir, 'kill.db');
    const child = spawn(process.execPath, ['-e', WRITER, file], { stdio: ['ignore', 'pipe', 'inherit'] });
    let acknowledged = 0;
    await new Promise<void>((resolve, reject) => {
      child.on('error', reject);
      child.stdout.on('data', (chunk: Buffer) => {
        acknowledged = Number(chunk.toString().trim().split('\n').pop());
        if (acknowledged >= 20) child.kill('SIGKILL');
      });
      child.on('exit', () => resolve());
    });
    const db = new DatabaseSync(file);
    try {
      expect(db.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
      const { rows, groups } = db.prepare('SELECT COUNT(*) AS rows, COUNT(DISTINCT n) AS groups FROM t').get() as { rows: number; groups: number };
      expect(groups).toBeGreaterThanOrEqual(acknowledged);
      expect(rows).toBe(groups * 50);
    } finally {
      db.close();
    }
  }, 30_000);
});
