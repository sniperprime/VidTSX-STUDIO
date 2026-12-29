// macOS: a render leaves no process behind, and the Mac stays awake while it
// runs. Cancel and quit, paused or not, end the render's processes within five
// seconds; after a crash the next start ends what was left. Starts the BUILT
// app on its own throwaway profile. Skipped elsewhere (pause-render.spec.ts
// covers Windows).
import { test, expect, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, mainWindow, closeApp, callApi, listJobs } from './helpers/app';
import { crashApp, holdsSleep, macRenderProcesses, stillAlive } from './helpers/mac-processes';

test.skip(process.platform !== 'darwin', 'macOS processes');

// Long enough that no test sees it finish.
const TSX = `import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
export const compositionConfig = { id: 'proc-test', width: 640, height: 360, fps: 30, durationInFrames: 9000 };
const Shot: React.FC = () => {
  const x = interpolate(useCurrentFrame(), [0, 8999], [0, 600]);
  return <AbsoluteFill style={{ backgroundColor: '#213' }}><div style={{ position: 'absolute', left: x, top: 60, width: 30, height: 30, background: '#30c080' }} /></AbsoluteFill>;
};
export default Shot;
`;

interface Running {
  app: ElectronApplication;
  page: Page;
  id: string;
  appPid: number;
}

const jobOf = async (page: Page, id: string) =>
  (await listJobs(page)).find((j) => j.id === id) as { status: string; framesRendered?: number; runPaused?: boolean } | undefined;

/** Start a render in a fresh app and wait until frames come out. */
async function startRender(profile: string): Promise<Running> {
  const tsx = join(profile, 'proc-test.tsx');
  writeFileSync(tsx, TSX, 'utf8');
  const app = await launch(profile);
  const page = await mainWindow(app);
  const res = await callApi<{ success: boolean; error?: string; job?: { id: string } }>(page, 'renderQueueSubmit', {
    filePath: tsx, fileName: 'proc-test.tsx', compositionId: 'proc-test', codec: 'h264', width: 640, height: 360, fps: 30,
    crf: 28, muted: true, scale: 1, everyNthFrame: 1, numberOfGifLoops: null, transparent: false, cpuUsage: null,
    gpuBackend: 'swangle', hardwareAcceleration: 'disable', outputPath: join(profile, 'out.mp4'),
  });
  expect(res.success, res.error).toBe(true);
  const id = (res.job as { id: string }).id;
  await expect.poll(async () => (await jobOf(page, id))?.framesRendered ?? 0, { timeout: 180_000 }).toBeGreaterThan(30);
  return { app, page, id, appPid: app.process().pid as number };
}

/** Pause, and wait until the render's browser is stopped. */
async function pause({ page, id, appPid }: Running): Promise<void> {
  expect((await callApi<{ success: boolean }>(page, 'renderQueuePauseJob', { id })).success).toBe(true);
  await expect.poll(() => {
    const browser = macRenderProcesses(appPid).filter((p) => p.name === 'chrome-headless-shell');
    return browser.length > 0 && browser.every((p) => p.stat.startsWith('T'));
  }, { timeout: 20_000 }).toBe(true);
}

const gone = (seen: Array<{ pid: number; name: string }>, timeout = 5_000) =>
  expect.poll(() => stillAlive(seen).map((p) => `${p.pid} ${p.name} ${p.stat}`), { timeout }).toEqual([]);

async function withProfile(run: (profile: string) => Promise<ElectronApplication | undefined>): Promise<void> {
  const profile = mkdtempSync(join(tmpdir(), 'vidtsx-mac-proc-'));
  let app: ElectronApplication | undefined;
  try {
    app = await run(profile);
  } finally {
    if (app) await closeApp(app);
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }
}

test('the Mac stays awake while a render runs, not while it is paused or after it is cancelled', async () => {
  test.setTimeout(600_000);
  await withProfile(async (profile) => {
    const run = await startRender(profile);
    await expect.poll(() => holdsSleep(run.appPid), { timeout: 10_000 }).toBe(true);
    await pause(run);
    await expect.poll(() => holdsSleep(run.appPid), { timeout: 10_000 }).toBe(false);
    expect((await callApi<{ success: boolean }>(run.page, 'renderQueueResumeJob', { id: run.id })).success).toBe(true);
    await expect.poll(() => holdsSleep(run.appPid), { timeout: 10_000 }).toBe(true);
    await callApi(run.page, 'renderQueueCancel', { id: run.id });
    await expect.poll(() => holdsSleep(run.appPid), { timeout: 10_000 }).toBe(false);
    return run.app;
  });
});

for (const paused of [false, true]) {
  const state = paused ? 'paused' : 'running';

  test(`cancel while ${state} leaves no render process`, async () => {
    test.setTimeout(600_000);
    await withProfile(async (profile) => {
      const run = await startRender(profile);
      if (paused) await pause(run);
      const seen = macRenderProcesses(run.appPid);
      expect(seen.length).toBeGreaterThan(0);
      await callApi(run.page, 'renderQueueCancel', { id: run.id });
      await gone(seen);
      return run.app;
    });
  });

  test(`quit while ${state} leaves no render process`, async () => {
    test.setTimeout(600_000);
    await withProfile(async (profile) => {
      const run = await startRender(profile);
      if (paused) await pause(run);
      const seen = macRenderProcesses(run.appPid);
      expect(seen.length).toBeGreaterThan(0);
      await closeApp(run.app);
      await gone(seen);
      return undefined;
    });
  });

  test(`after a crash while ${state}, the next start ends what was left`, async () => {
    test.setTimeout(600_000);
    await withProfile(async (profile) => {
      const run = await startRender(profile);
      if (paused) await pause(run);
      const seen = macRenderProcesses(run.appPid);
      await crashApp(run.app);
      // Without this the test would pass with nothing to clean up.
      expect(stillAlive(seen).length).toBeGreaterThan(0);
      const app = await launch(profile);
      const page = await mainWindow(app);
      await gone(seen, 30_000);
      await callApi(page, 'renderQueueCancel', { id: run.id });
      return app;
    });
  });
}
