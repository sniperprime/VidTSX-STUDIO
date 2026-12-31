// macOS window lifecycle: closing the window is not quitting, the Dock and a
// project file bring it back, and one Cmd+Q really quits. Starts the BUILT app
// on its own throwaway profile. Skipped elsewhere: Windows keeps close = quit.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, mainWindow, callApi, listJobs, openQueue, row } from './helpers/app';
import { seedProject, openProject } from './helpers/studio-project';
import { macKillTree } from './helpers/mac-processes';

test.skip(process.platform !== 'darwin', 'macOS window lifecycle');

const LONG = `import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
export const compositionConfig = { id: 'life-long', width: 640, height: 360, fps: 30, durationInFrames: 9000 };
const Shot: React.FC = () => {
  const x = interpolate(useCurrentFrame(), [0, 8999], [0, 600]);
  return <AbsoluteFill style={{ backgroundColor: '#123' }}><div style={{ position: 'absolute', left: x, top: 40, width: 30, height: 30, background: '#e0a030' }} /></AbsoluteFill>;
};
export default Shot;
`;

type WindowState = 'visible' | 'hidden' | 'gone';

interface Asked { message: string; buttons: string[] }

const windowState = (app: ElectronApplication): Promise<WindowState> =>
  app.evaluate(({ BrowserWindow }) => {
    // A window on its way out is still listed for a moment.
    const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && !w.webContents.isDestroyed() && w.webContents.getURL().includes('renderer/index.html'));
    if (!win) return 'gone';
    return win.isVisible() ? 'visible' : 'hidden';
  });

const closeWindow = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().includes('renderer/index.html'))?.close());

/** The Dock icon, which no test can click. */
const clickDock = (app: ElectronApplication) => app.evaluate(({ app: a }) => { a.emit('activate'); });

/** A project file double-clicked in Finder. */
const openFile = (app: ElectronApplication, path: string) =>
  app.evaluate(({ app: a }, file) => { a.emit('open-file', { preventDefault: () => undefined }, file); }, path);

/** One Cmd+Q. Asked for on the next tick, so the call returns before any exit. */
const quitOnce = (app: ElectronApplication) => app.evaluate(({ app: a }) => { setImmediate(() => a.quit()); });

/** Replace the native question with a recording one that gives `answer` (0 keep, 1 quit). */
const answerQuitQuestion = (app: ElectronApplication, answer: number) =>
  app.evaluate(({ dialog }, response) => {
    const g = globalThis as unknown as { asked?: Asked[] };
    g.asked ??= [];
    dialog.showMessageBox = (async (...args: unknown[]) => {
      const options = args[args.length - 1] as Asked;
      g.asked!.push({ message: options.message, buttons: options.buttons });
      return { response, checkboxChecked: false };
    }) as typeof dialog.showMessageBox;
  }, answer);

const asked = (app: ElectronApplication) => app.evaluate(() => (globalThis as unknown as { asked?: Asked[] }).asked ?? []);

/** Kept from the launch: app.process() throws once the app has gone. */
const processes = new WeakMap<ElectronApplication, ReturnType<ElectronApplication['process']>>();

function exited(app: ElectronApplication, ms: number): Promise<boolean> {
  const proc = processes.get(app)!;
  if (proc.exitCode !== null || proc.signalCode !== null) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    proc.once('exit', () => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

/** The window is on screen (shown a moment after its page loads). */
async function shown(app: ElectronApplication): Promise<Page> {
  const page = await mainWindow(app);
  await expect.poll(() => windowState(app), { timeout: 30_000 }).toBe('visible');
  return page;
}

async function withApp(
  run: (app: ElectronApplication, page: Page, profile: string) => Promise<void>,
  env: Record<string, string> = {},
): Promise<void> {
  const profile = mkdtempSync(join(tmpdir(), 'vidtsx-mac-life-'));
  // No canned answer: the question is answered (or counted) through the dialog.
  const app = await launch(profile, { VIDTSX_E2E_QUIT_ANSWER: '', ...env });
  processes.set(app, app.process());
  try {
    await answerQuitQuestion(app, 1);
    await run(app, await shown(app), profile);
  } finally {
    // This test's own processes only, and only if the app is still there. The whole
    // tree: a Mac leaves a killed app's render browser running.
    if (!(await exited(app, 0))) {
      macKillTree(processes.get(app)!.pid as number);
      await exited(app, 10_000);
    }
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }
}

async function startRender(page: Page, profile: string, frames = 9000): Promise<string> {
  const filePath = join(profile, 'life-long.tsx');
  writeFileSync(filePath, LONG.replace('durationInFrames: 9000', `durationInFrames: ${frames}`), 'utf8');
  const res = await callApi<{ success: boolean; error?: string; job?: { id: string } }>(page, 'renderQueueSubmit', {
    filePath, fileName: 'life-long.tsx', compositionId: 'life-long', codec: 'h264', width: 640, height: 360, fps: 30,
    crf: 28, muted: true, gpuBackend: 'swangle', hardwareAcceleration: 'disable', outputPath: join(profile, 'life-long.mp4'),
  });
  expect(res.success, res.error).toBe(true);
  const id = (res.job as { id: string }).id;
  await expect.poll(() => framesOf(page, id), { timeout: 240_000 }).toBeGreaterThanOrEqual(30);
  return id;
}

type Job = Awaited<ReturnType<typeof listJobs>>[number] & { framesRendered?: number };

const jobOf = async (page: Page, id: string): Promise<Job | undefined> => (await listJobs(page)).find((j) => j.id === id) as Job | undefined;

async function framesOf(page: Page, id: string): Promise<number> {
  return (await jobOf(page, id))?.framesRendered ?? 0;
}

async function keepRunning(page: Page): Promise<void> {
  const res = await callApi<{ success: boolean; error?: string }>(page, 'backgroundSettingsSet', { closeToTray: true });
  expect(res.success, res.error).toBe(true);
}

/** The menu of the menu bar icon; null while there is no icon (also when its image failed to load). */
const trayModel = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as unknown as { __vidtsxTray?: { model(): unknown } }).__vidtsxTray?.model() ?? null);

test('the menu bar icon is there only while Keep running is on', async () => {
  await withApp(async (app, page) => {
    expect(await trayModel(app)).toBeNull();
    await keepRunning(page);
    await expect.poll(() => trayModel(app)).not.toBeNull();
    const off = await callApi<{ success: boolean }>(page, 'backgroundSettingsSet', { closeToTray: false });
    expect(off.success).toBe(true);
    await expect.poll(() => trayModel(app)).toBeNull();
  }, { VIDTSX_E2E_TRAY: '1' });
});

for (const mode of ['closed', 'hidden'] as const) {
  test(`closing the window mid-render leaves it ${mode} with no question, and the Dock brings the progress back`, async () => {
    test.setTimeout(600_000);
    await withApp(async (app, page, profile) => {
      if (mode === 'hidden') await keepRunning(page);
      const id = await startRender(page, profile);
      const before = await framesOf(page, id);
      await closeWindow(app);
      await expect.poll(() => windowState(app), { timeout: 15_000 }).toBe(mode === 'hidden' ? 'hidden' : 'gone');
      await new Promise((r) => setTimeout(r, 10_000));
      expect(await asked(app)).toEqual([]);
      expect(await exited(app, 0)).toBe(false);

      await clickDock(app);
      const again = await shown(app);
      const job = await jobOf(again, id);
      expect(job?.status).toBe('rendering');
      expect(job?.restarts ?? 0).toBe(0);
      expect(job?.framesRendered ?? 0).toBeGreaterThan(before);
      await openQueue(again);
      await expect(row(again, id)).toBeVisible();
    });
  });
}

test('a render finishes with no window open', async () => {
  test.setTimeout(600_000);
  await withApp(async (app, page, profile) => {
    const id = await startRender(page, profile, 240);
    await closeWindow(app);
    await expect.poll(() => windowState(app), { timeout: 15_000 }).toBe('gone');
    const output = join(profile, 'life-long.mp4');
    await expect.poll(() => existsSync(output) && statSync(output).size > 0, { timeout: 240_000 }).toBe(true);
    await clickDock(app);
    const again = await shown(app);
    await expect.poll(async () => (await jobOf(again, id))?.status, { timeout: 60_000 }).toBe('done');
  });
});

test('Cmd+Q mid-render asks, keeps rendering on "keep", and quits on "quit anyway"', async () => {
  test.setTimeout(600_000);
  await withApp(async (app, page, profile) => {
    const id = await startRender(page, profile);
    await answerQuitQuestion(app, 0);
    await quitOnce(app);
    await expect.poll(async () => (await asked(app)).length, { timeout: 15_000 }).toBe(1);
    expect((await asked(app))[0].buttons).toEqual(['Keep rendering', 'Quit anyway']);
    expect(await exited(app, 3_000)).toBe(false);
    expect((await listJobs(page)).find((j) => j.id === id)?.status).toBe('rendering');

    // The same question with no window on screen.
    await closeWindow(app);
    await expect.poll(() => windowState(app), { timeout: 15_000 }).toBe('gone');
    await answerQuitQuestion(app, 1);
    await quitOnce(app);
    expect(await exited(app, 40_000)).toBe(true);
  });
});

for (const mode of ['open', 'closed', 'hidden'] as const) {
  test(`one Cmd+Q quits with the window ${mode}`, async () => {
    test.setTimeout(300_000);
    await withApp(async (app, page) => {
      if (mode === 'hidden') await keepRunning(page);
      if (mode !== 'open') {
        await closeWindow(app);
        await expect.poll(() => windowState(app), { timeout: 15_000 }).toBe(mode === 'hidden' ? 'hidden' : 'gone');
        expect(await exited(app, 3_000)).toBe(false);
      }
      await quitOnce(app);
      expect(await exited(app, 40_000)).toBe(true);
    });
  });
}

for (const mode of ['closed', 'hidden'] as const) {
  test(`open-file shows the window and the import dialog when it was ${mode}`, async () => {
    test.setTimeout(300_000);
    await withApp(async (app, page, profile) => {
      if (mode === 'hidden') await keepRunning(page);
      // Not a real package: the dialog opens either way and says why it cannot import.
      const file = join(profile, 'from-finder.vidtsx');
      writeFileSync(file, 'not a package', 'utf8');
      await closeWindow(app);
      await expect.poll(() => windowState(app), { timeout: 15_000 }).toBe(mode === 'hidden' ? 'hidden' : 'gone');
      await openFile(app, file);
      const again = await shown(app);
      await expect(again.locator('[data-import-package-dialog]')).toBeVisible({ timeout: 30_000 });
    });
  });
}

for (const mode of ['closed', 'hidden'] as const) {
  test(`an edit made just before closing is saved (window ${mode})`, async () => {
    test.setTimeout(300_000);
    await withApp(async (app, page, profile) => {
      if (mode === 'hidden') await keepRunning(page);
      const id = await seedProject(page, profile, 'Lifecycle');
      await openProject(page, id);
      const file = join(profile, 'studio', 'projects', id, 'project.json');
      const tracks = () => (JSON.parse(readFileSync(file, 'utf8')) as { timeline: { tracks: unknown[] } }).timeline.tracks.length;
      const before = tracks();
      const addTrack = async (on: Page) => {
        await on.getByRole('button', { name: /add track/i }).filter({ visible: true }).first().click();
        await on.getByRole('menuitem', { name: /video/i }).click();
      };
      await addTrack(page);
      await closeWindow(app);
      await expect.poll(tracks, { timeout: 10_000 }).toBe(before + 1);
      if (mode === 'closed') return;

      // The same page comes back and is used again: it must go on saving.
      await clickDock(app);
      const again = await shown(app);
      await expect(again.getByText('Saved', { exact: true }).filter({ visible: true })).toBeVisible();
      await addTrack(again);
      await expect.poll(tracks, { timeout: 10_000 }).toBe(before + 2);
      await expect(again.getByText('Saved', { exact: true }).filter({ visible: true })).toBeVisible();
    });
  });
}

// Takes the screen for a few seconds, as the full screen case in mac-window.spec.ts does.
test('closing from full screen with Keep running hides an ordinary window', async () => {
  test.setTimeout(300_000);
  await withApp(async (app, page) => {
    await keepRunning(page);
    const fullScreen = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().includes('renderer/index.html'))?.isFullScreen() ?? null);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('renderer/index.html'))?.setFullScreen(true));
    // The title bar goes once macOS has finished the change.
    await expect(page.getByTestId('title-bar')).toHaveCount(0, { timeout: 30_000 });
    await closeWindow(app);
    await expect.poll(() => windowState(app), { timeout: 30_000 }).toBe('hidden');
    expect(await fullScreen()).toBe(false);
    await clickDock(app);
    const again = await shown(app);
    expect(await fullScreen()).toBe(false);
    await expect(again.getByTestId('title-bar')).toBeVisible();
  });
});

test('Settings chosen from the menu with the window closed opens the window on Settings', async () => {
  test.setTimeout(300_000);
  await withApp(async (app) => {
    await closeWindow(app);
    await expect.poll(() => windowState(app), { timeout: 15_000 }).toBe('gone');
    await app.evaluate(({ Menu }) => {
      Menu.getApplicationMenu()?.items[0].submenu?.items.find((i) => i.label === 'Settings…')?.click();
    });
    const again = await shown(app);
    await expect(again.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible({ timeout: 20_000 });
  });
});
