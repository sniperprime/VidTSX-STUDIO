// macOS: a render leaves no process behind, and the Mac stays awake while it
// runs. Cancel and quit, paused or not, end the render's processes within five
// seconds; after a crash the next start ends what was left. A render whose
// browser dies carries on; one whose encoder dies fails and can be tried
// again. Starts the BUILT app on its own throwaway profile. Skipped elsewhere
// (pause-render.spec.ts covers Windows).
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

/** What the test in hand started, so a failed one still cleans up. */
const started: { apps: ElectronApplication[]; seen: Array<{ pid: number; name: string }> } = { apps: [], seen: [] };

async function open(profile: string): Promise<ElectronApplication> {
  const app = await launch(profile);
  started.apps.push(app);
  return app;
}

function renderProcesses(appPid: number): ReturnType<typeof macRenderProcesses> {
  const seen = macRenderProcesses(appPid);
  started.seen.push(...seen);
  return seen;
}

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
  const app = await open(profile);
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

async function withProfile(run: (profile: string) => Promise<void>): Promise<void> {
  const profile = mkdtempSync(join(tmpdir(), 'vidtsx-mac-proc-'));
  try {
    await run(profile);
  } finally {
    for (const app of started.apps.splice(0)) await closeApp(app).catch(() => undefined);
    for (const left of stillAlive(started.seen.splice(0))) process.kill(left.pid, 'SIGKILL');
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
  });
});

test('a render whose browser dies carries on with a new one', async () => {
  test.setTimeout(600_000);
  await withProfile(async (profile) => {
    const run = await startRender(profile);
    // The browser the app started; its helpers hang below it.
    const browser = () => macRenderProcesses(run.appPid).find((p) => p.name === 'chrome-headless-shell' && p.ppid === run.appPid);
    const first = browser();
    expect(first).toBeDefined();
    const old = renderProcesses(run.appPid).filter((p) => p.name === 'chrome-headless-shell');
    const frames = (await jobOf(run.page, run.id))?.framesRendered ?? 0;
    process.kill((first as { pid: number }).pid, 'SIGKILL');
    await expect.poll(() => browser()?.pid ?? first?.pid, { timeout: 60_000 }).not.toBe(first?.pid);
    await expect.poll(async () => (await jobOf(run.page, run.id))?.framesRendered ?? 0, { timeout: 120_000 }).toBeGreaterThan(frames + 60);
    await gone(old);
    const seen = renderProcesses(run.appPid);
    await callApi(run.page, 'renderQueueCancel', { id: run.id });
    await gone(seen);
  });
});

test('a render whose encoder dies fails, leaves no process, and can be tried again', async () => {
  test.setTimeout(600_000);
  await withProfile(async (profile) => {
    const run = await startRender(profile);
    const seen = renderProcesses(run.appPid);
    const encoder = seen.find((p) => p.name === 'ffmpeg');
    expect(encoder).toBeDefined();
    process.kill((encoder as { pid: number }).pid, 'SIGKILL');
    await expect.poll(async () => (await jobOf(run.page, run.id))?.status, { timeout: 60_000 }).toBe('error');
    await gone(seen);
    expect((await callApi<{ success: boolean }>(run.page, 'renderQueueRetry', { id: run.id })).success).toBe(true);
    await expect.poll(async () => (await jobOf(run.page, run.id))?.status, { timeout: 30_000 }).toMatch(/^(queued|rendering)$/);
    await callApi(run.page, 'renderQueueCancel', { id: run.id });
  });
});

for (const paused of [false, true]) {
  const state = paused ? 'paused' : 'running';

  test(`cancel while ${state} leaves no render process`, async () => {
    test.setTimeout(600_000);
    await withProfile(async (profile) => {
      const run = await startRender(profile);
      if (paused) await pause(run);
      const seen = renderProcesses(run.appPid);
      expect(seen.length).toBeGreaterThan(0);
      await callApi(run.page, 'renderQueueCancel', { id: run.id });
      await gone(seen);
    });
  });

  test(`quit while ${state} leaves no render process`, async () => {
    test.setTimeout(600_000);
    await withProfile(async (profile) => {
      const run = await startRender(profile);
      if (paused) await pause(run);
      const seen = renderProcesses(run.appPid);
      expect(seen.length).toBeGreaterThan(0);
      await closeApp(run.app);
      await gone(seen);
    });
  });

  test(`after a crash while ${state}, the next start ends what was left`, async () => {
    test.setTimeout(600_000);
    await withProfile(async (profile) => {
      const run = await startRender(profile);
      if (paused) await pause(run);
      const seen = renderProcesses(run.appPid);
      await crashApp(run.app);
      // Without this the test would pass with nothing to clean up.
      expect(stillAlive(seen).length).toBeGreaterThan(0);
      const page = await mainWindow(await open(profile));
      await gone(seen, 30_000);
      await callApi(page, 'renderQueueCancel', { id: run.id });
    });
  });
}
