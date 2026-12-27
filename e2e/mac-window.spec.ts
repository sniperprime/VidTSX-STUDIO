// macOS: the window has no system title bar, so the app draws a drag area above
// its content and drops it in full screen.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, mainWindow, closeApp, callApi } from './helpers/app';

const region = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => getComputedStyle(el).getPropertyValue('-webkit-app-region'));

async function setFullScreen(app: ElectronApplication, on: boolean): Promise<void> {
  await app.evaluate(async ({ BrowserWindow }, on) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('renderer/index.html'));
    if (!win || win.isFullScreen() === on) return;
    win.setFullScreenable(true);
    await new Promise<void>((done) => {
      if (on) win.once('enter-full-screen', () => done());
      else win.once('leave-full-screen', () => done());
      win.setFullScreen(on);
    });
  }, on);
}

let app: ElectronApplication;
let page: Page;
let profile: string;

test.beforeAll(async () => {
  test.skip(process.platform !== 'darwin', 'macOS window chrome');
  profile = mkdtempSync(join(tmpdir(), 'vidtsx-mac-window-'));
  app = await launch(profile);
  page = await mainWindow(app);
});

test.afterAll(async () => {
  if (app) await closeApp(app);
  if (!profile) return;
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch (err) {
    console.warn(`Temp profile left behind: ${String(err)}`);
  }
});

test('a 32px drag area sits above the app and leaves the window buttons room', async () => {
  const bar = page.getByTestId('title-bar');
  await expect(bar).toBeVisible();
  const box = await bar.boundingBox();
  expect(box).toMatchObject({ x: 0, y: 0, height: 32 });
  expect(await region(page, '[data-testid="title-bar"]')).toBe('drag');
  await expect.poll(() => bar.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

  // Nothing of the sidebar is under the window buttons.
  const home = await page.getByRole('button', { name: 'Home' }).filter({ visible: true }).first().boundingBox();
  expect(home!.y).toBeGreaterThanOrEqual(32);
  // The bar takes its 32px from the content: the page itself does not scroll.
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
});

test('a full-window overlay turns the drag area under it off', async () => {
  await page.getByRole('button', { name: 'Settings' }).filter({ visible: true }).first().click();
  const overlay = page.locator('.fixed.inset-0').filter({ visible: true }).first();
  await expect(overlay).toBeVisible();
  expect(await region(page, '.fixed.inset-0')).toBe('no-drag');
  await page.keyboard.press('Escape');
});

test('full screen drops the title bar, and leaving brings it back', async () => {
  const bar = page.getByTestId('title-bar');
  try {
    await setFullScreen(app, true);
    await expect(bar).toHaveCount(0);
    // A reload in full screen starts without it too.
    await page.reload();
    await expect(page.getByRole('button', { name: 'Home' }).filter({ visible: true }).first()).toBeVisible();
    // The page asked for this before we do, so it has its answer by now too.
    expect(await callApi(page, 'appGetInfo')).toMatchObject({ platform: 'darwin', fullScreen: true });
    await expect(bar).toHaveCount(0);
  } finally {
    await setFullScreen(app, false);
  }
  await expect(bar).toBeVisible();
});
