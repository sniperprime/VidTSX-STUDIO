// macOS: importing a video gives a thumbnail, a preview proxy and a waveform.
// The bundled ffmpeg loads its libraries only when the app passes the folder to
// each child, so the app is started WITHOUT DYLD_LIBRARY_PATH.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ffmpegEnv } from '../src/main/platform/ffmpeg-env';
import { launch, mainWindow, closeApp, callApi } from './helpers/app';
import { solidPng } from './helpers/probe-media';

const COMPOSITOR = join(process.cwd(), 'node_modules', '@remotion', 'compositor-darwin-arm64');

interface Asset {
  id: string;
  kind: string;
  probe: { hasAudio: boolean };
  thumbnail?: { path: string; status: string };
}

interface JobEvent {
  assetId: string;
  kind: string;
  status: string;
  relPath?: string;
}

function bundled(tool: 'ffmpeg' | 'ffprobe', args: string[]): string {
  const binary = join(COMPOSITOR, tool);
  return execFileSync(binary, args, { env: ffmpegEnv(binary, 'darwin'), encoding: 'utf8' });
}

/** Two seconds of one colour with a tone, made with the bundled ffmpeg only. */
function makeClip(folder: string): string {
  const frame = join(folder, 'frame.png');
  const clip = join(folder, 'clip.mp4');
  writeFileSync(frame, solidPng(64, [10, 90, 40]));
  bundled('ffmpeg', [
    '-v', 'error', '-y', '-loop', '1', '-framerate', '30', '-i', frame,
    '-filter_complex', 'sine=frequency=440:duration=2[a];[0:v]scale=1280:720,format=yuv420p[v]',
    '-map', '[v]', '-map', '[a]', '-t', '2', '-c:v', 'libx264', '-c:a', 'aac', clip,
  ]);
  return clip;
}

test('an imported video gets a thumbnail, a proxy and a waveform', async () => {
  test.skip(process.platform !== 'darwin', 'macOS only');
  const profile = realpathSync(mkdtempSync(join(tmpdir(), 'vidtsx-mac-media-')));
  const app = await launch(profile);
  try {
    expect(await app.evaluate(() => process.env.DYLD_LIBRARY_PATH)).toBeUndefined();
    const page = await mainWindow(app);

    const created = await callApi<{ success: boolean; error?: string; project?: { id: string } }>(page, 'studioProjectCreate', {
      name: 'Mac media', width: 1280, height: 720, fps: 30,
    });
    expect(created.success, created.error).toBe(true);
    const projectId = created.project!.id;

    const imported = await callApi<{ success: boolean; error?: string; errors?: string[]; assets?: Asset[] }>(
      page, 'studioMediaImport', { projectId, filePaths: [makeClip(profile)] },
    );
    expect(imported.success, imported.error).toBe(true);
    expect(imported.errors ?? []).toEqual([]);
    const asset = imported.assets![0];
    expect(asset.kind).toBe('video');
    expect(asset.probe.hasAudio).toBe(true);
    expect(asset.thumbnail?.status).toBe('ready');

    const read = async (relPath: string): Promise<Buffer> => {
      const res = await callApi<{ success: boolean; error?: string; data?: string }>(page, 'studioCacheRead', { projectId, relPath });
      expect(res.success, res.error).toBe(true);
      return Buffer.from(res.data ?? '', 'base64');
    };
    expect((await read(asset.thumbnail!.path)).length).toBeGreaterThan(0);

    // Collect the job events as the editor does, then ask for the caches.
    await page.evaluate(() => {
      const target = window as unknown as {
        jobEvents: unknown[];
        api: { onStudioMediaJobEvent(cb: (e: unknown) => void): void };
      };
      target.jobEvents = [];
      target.api.onStudioMediaJobEvent((e) => target.jobEvents.push(e));
    });
    const prepared = await callApi<{ success: boolean; error?: string }>(page, 'studioMediaPrepare', {
      projectId,
      assets: [{ id: asset.id, kind: 'video', path: join(profile, 'clip.mp4'), hasAudio: true }],
    });
    expect(prepared.success, prepared.error).toBe(true);

    const finished = () => page.evaluate(() =>
      (window as unknown as { jobEvents: JobEvent[] }).jobEvents.filter((e) => e.status === 'ready' || e.status === 'error'));
    await expect.poll(async () => (await finished()).length, { timeout: 90_000 }).toBeGreaterThanOrEqual(2);
    const events = await finished();
    const done = (kind: string) => events.find((e) => e.kind === kind);
    expect(done('proxy')?.status).toBe('ready');
    expect(done('waveform')?.status).toBe('ready');

    const waveform = JSON.parse((await read(done('waveform')!.relPath!)).toString('utf8')) as { peaks: number[] };
    expect(Math.max(...waveform.peaks)).toBeGreaterThan(0);

    const studio = join(profile, 'studio');
    const proxyName = done('proxy')!.relPath!;
    const proxyFile = readdirSync(studio, { recursive: true, encoding: 'utf8' }).find((f) => f.endsWith(proxyName));
    expect(proxyFile, `${proxyName} under the project folder`).toBeDefined();
    const proxy = join(studio, proxyFile!);
    expect(statSync(proxy).size).toBeGreaterThan(0);
    const streams = bundled('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', proxy]);
    expect(streams).toContain('video');
  } finally {
    await closeApp(app);
    // The app may still be letting go of its files. A leftover temp folder must
    // not hide the test's own result.
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
    } catch (err) {
      console.warn(`Temp profile left behind: ${String(err)}`);
    }
  }
});
