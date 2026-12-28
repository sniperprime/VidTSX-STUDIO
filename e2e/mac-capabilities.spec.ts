// Features macOS does not have yet: every place that offers one is switched off
// and says why, and a failed check offers to try again. Starts the BUILT app on
// its own throwaway profile. Skipped elsewhere: Windows holds nothing back.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, mainWindow, closeApp, callApi } from './helpers/app';
import { seriousViolations } from './helpers/a11y';

test.skip(process.platform !== 'darwin', 'macOS has features still missing');

const REASON = 'Not available on Mac yet.';
const UNKNOWN = 'Could not check if this works on your computer.';

async function withApp(run: (app: ElectronApplication, page: Page) => Promise<void>): Promise<void> {
  const profile = mkdtempSync(join(tmpdir(), 'vidtsx-caps-'));
  const app = await launch(profile);
  try {
    await run(app, await mainWindow(app));
  } finally {
    await closeApp(app);
    rmSync(profile, { recursive: true, force: true });
  }
}

/** Every visited screen stays mounted, so only what is on screen counts. */
const on = (page: Page, selector: string): Locator => page.locator(selector).filter({ visible: true });

async function openAiModels(page: Page, section: string): Promise<void> {
  await page.getByRole('button', { name: 'AI', exact: true }).click();
  const tab = on(page, `[data-ai-section="${section}"]`);
  await tab.click();
  await expect(tab).toHaveAttribute('aria-current', 'page');
}

const openSettings = (page: Page) => page.getByTitle('Settings').filter({ visible: true }).first().click();

/** Replace main's answer with `answer`. */
async function answerCapabilities(app: ElectronApplication, answer: unknown): Promise<void> {
  await app.evaluate(({ ipcMain }, value) => {
    ipcMain.removeHandler('app:get-capabilities');
    ipcMain.handle('app:get-capabilities', () => value);
  }, answer);
}

test('the answer names the platform and gives each missing feature a reason', async () => {
  await withApp(async (_app, page) => {
    const res = await callApi(page, 'appGetCapabilities');
    expect(res).toMatchObject({
      success: true,
      platform: 'darwin',
      arch: process.arch,
      capabilities: {
        sdCli: { available: false, reason: REASON },
        aiRuntime: { available: false, reason: REASON },
        codexCli: { available: true },
      },
    });
  });
});

test('AI Models switches off what a Mac cannot install or sign in to, and says why', async () => {
  await withApp(async (_app, page) => {
    await openAiModels(page, 'overview');
    for (const id of ['whisper-cpp', 'sd-cli', 'ffmpeg-full', 'ai-runtime']) {
      const row = on(page, `[data-runtime-row="${id}"]`);
      await expect(row).toContainText(REASON);
      await expect(row.getByRole('button', { name: /install/i }).first()).toBeDisabled();
    }
    // The screen's older dim captions are below contrast already; this checks what is new.
    expect(await seriousViolations(page, '[data-capability-note]')).toEqual([]);

    await openAiModels(page, 'providers');
    await expect(page.getByRole('button', { name: 'Sign in', exact: true }).filter({ visible: true })).toBeDisabled();
    await expect(page.getByText('a window opens')).toHaveCount(0);
    const google = on(page, '[data-provider-row="gemini-cli"]');
    await expect(google).toContainText(REASON);
    await expect(google.getByRole('button', { name: 'How to set up' })).toBeDisabled();
    const codex = on(page, '[data-provider-row="codex-cli"]');
    await expect(codex.getByRole('button', { name: 'How to set up' })).toBeEnabled();
    await expect(codex).not.toContainText(REASON);
    expect(await seriousViolations(page, '[data-capability-note]')).toEqual([]);

    await openAiModels(page, 'audio');
    const whisper = on(page, '[data-local-runtime="whisper-cpp"]');
    await expect(whisper).toContainText(REASON);
    await expect(whisper.getByRole('button', { name: 'Install' })).toBeDisabled();
    // A model is of no use without its engine, so it is not offered for download.
    await expect(on(page, '[data-catalog-row] button:has-text("Download")').first()).toBeDisabled();

    await openAiModels(page, 'image');
    await expect(on(page, '[data-local-runtime="sd-cli"]')).toContainText(REASON);
    await expect(on(page, '[data-catalog-row] button:has-text("Download")').first()).toBeDisabled();
  });
});

test('Settings leaves out what only Windows has and switches off the encoder download', async () => {
  await withApp(async (_app, page) => {
    await openSettings(page);
    await expect(on(page, '[data-background-settings="ready"]')).toBeVisible();
    await expect(page.getByLabel('Keep running in the menu bar when I close the window')).toBeVisible();
    await expect(page.getByLabel('Start with Windows')).toHaveCount(0);
    await expect(page.getByLabel('Start minimized')).toHaveCount(0);

    const encoder = on(page, '[data-proxy-gpu-row]');
    await expect(encoder).toContainText(REASON);
    await expect(encoder.locator('[data-proxy-gpu-download]')).toBeDisabled();
    // Updates: the update service gives its own reason and offers no check.
    await expect(page.getByRole('button', { name: 'Check for updates' })).toHaveCount(0);
  });
});

test('a failed check switches features off and works again after Try again', async () => {
  await withApp(async (app, page) => {
    await answerCapabilities(app, { success: false, error: 'boom' });
    // A fresh page, so no earlier answer is left over.
    await page.reload();
    await mainWindow(app);
    // The screens listen for navigation only once they are mounted.
    await expect(page.getByTitle('Settings').filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });

    await openAiModels(page, 'providers');
    const codex = on(page, '[data-provider-row="codex-cli"]');
    await expect(codex).toContainText(UNKNOWN);
    await expect(codex).not.toContainText('boom');
    await expect(codex.getByRole('button', { name: 'How to set up' })).toBeDisabled();

    const real = {
      success: true,
      platform: 'darwin',
      arch: 'arm64',
      capabilities: Object.fromEntries(
        ['whisper', 'sdCli', 'aiRuntime', 'ffmpegFull', 'codexCli', 'agyCli', 'claudeSignIn', 'startAtLogin', 'autoUpdate']
          .map((id) => [id, id === 'codexCli' ? { available: true } : { available: false, reason: REASON }]),
      ),
    };
    await answerCapabilities(app, real);
    await codex.getByRole('button', { name: 'Try again' }).click();
    await expect(codex.getByRole('button', { name: 'How to set up' })).toBeEnabled();
    // One retry answers every card.
    await expect(on(page, '[data-provider-row="gemini-cli"]')).toContainText(REASON);
  });
});
