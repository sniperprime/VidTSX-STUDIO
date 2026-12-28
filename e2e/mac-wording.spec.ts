// No Windows words on a Mac: every screen, AI Models section and Settings is
// opened and its text, tooltips and placeholders are searched. Starts the BUILT
// app on its own throwaway profile. Skipped elsewhere: Windows keeps its words.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, mainWindow, closeApp, callApi } from './helpers/app';
import { seedProject, openProject } from './helpers/studio-project';

test.skip(process.platform !== 'darwin', 'macOS wording');

const WINDOWS_WORDS = /\bWindows\b|PowerShell|\bExplorer\b|\.exe\b|Visual C\+\+|Direct3D|\b[Tt]ray\b|[Nn]ear the clock|this PC\b|\b[A-Z]:\\/;

/** Every piece of text in the page, hidden screens included, that uses one of
 *  the words. Text is joined per element, as React splits a sentence. */
function windowsWords(page: Page): Promise<string[]> {
  return page.evaluate((source) => {
    const words = new RegExp(source);
    const found = new Set<string>();
    for (const el of document.body.querySelectorAll('*')) {
      // Announcements come from the network: not the app's own words.
      if (el.closest('script, style, [data-news-card]')) continue;
      const own = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join('');
      const texts = [own, ...['title', 'placeholder', 'aria-label', 'alt'].map((a) => el.getAttribute(a) ?? '')];
      for (const text of texts) if (words.test(text)) found.add(text.trim());
    }
    return [...found];
  }, WINDOWS_WORDS.source);
}

async function withApp(run: (app: ElectronApplication, page: Page, profile: string) => Promise<void>): Promise<void> {
  const profile = mkdtempSync(join(tmpdir(), 'vidtsx-words-'));
  const app = await launch(profile);
  try {
    await run(app, await mainWindow(app), profile);
  } finally {
    await closeApp(app);
    rmSync(profile, { recursive: true, force: true });
  }
}

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click();

/** Screens read their data after they appear. */
const settle = (page: Page) => page.waitForTimeout(700);

test('the search finds a Windows word where there is one', async () => {
  await withApp(async (_app, page) => {
    await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.title = 'Show in Explorer';
      probe.textContent = 'Open PowerShell';
      document.body.appendChild(probe);
    });
    expect(await windowsWords(page)).toEqual(['Open PowerShell', 'Show in Explorer']);
  });
});

test('no screen or AI Models section uses a Windows word', async () => {
  test.setTimeout(240_000);
  await withApp(async (_app, page, profile) => {
    // Made before Studio is first shown, so its list holds the project.
    const project = await seedProject(page, profile, 'words');
    for (const screen of ['Home', 'Studio', 'Motion', 'Agents', 'Flows', 'Images', 'Transcribe', 'Videos', '3D', 'Assets', 'AI']) {
      await press(page, screen);
      await settle(page);
      expect(await windowsWords(page), screen).toEqual([]);
    }
    await page.getByRole('button', { name: /^(\d+\s*)?Queue$/ }).filter({ visible: true }).first().click();
    await settle(page);
    expect(await windowsWords(page), 'Queue').toEqual([]);

    await press(page, 'AI');
    const sections = await page.locator('[data-ai-section]').filter({ visible: true }).evaluateAll((els) => els.map((e) => e.getAttribute('data-ai-section')!));
    expect(sections.length).toBeGreaterThan(5);
    for (const section of sections) {
      await page.locator(`[data-ai-section="${section}"]`).filter({ visible: true }).click();
      await settle(page);
      if (section === 'providers') {
        const codex = page.locator('[data-provider-row="codex-cli"]').filter({ visible: true });
        await codex.getByRole('button', { name: 'How to set up' }).click();
        await expect(codex).toContainText('Open Terminal');
      }
      expect(await windowsWords(page), `AI Models: ${section}`).toEqual([]);
    }

    await openProject(page, project);
    await settle(page);
    expect(await windowsWords(page), 'Studio editor').toEqual([]);
  });
});

test('Settings and the folder dialog use Mac words', async () => {
  await withApp(async (_app, page) => {
    await page.getByTitle('Settings').filter({ visible: true }).first().click();
    await expect(page.locator('[data-background-settings="ready"]').filter({ visible: true })).toBeVisible();
    await expect(page.getByLabel('Keep running in the menu bar when I close the window')).toBeVisible();
    await expect(page.getByLabel('Default GPU backend').locator('option', { hasText: 'ANGLE (Metal)' })).toHaveCount(1);
    await settle(page);
    expect(await windowsWords(page), 'Settings').toEqual([]);

    await page.getByRole('button', { name: 'Change', exact: true }).click();
    await expect(page.getByLabel('Folder', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Folder', { exact: true })).toHaveAttribute('placeholder', '/Volumes/Media/My library');
    expect(await windowsWords(page), 'Library folder dialog').toEqual([]);
  });
});

test('messages from the app itself use Mac words', async () => {
  await withApp(async (_app, page) => {
    const refused = await callApi<{ success: boolean; error?: string }>(page, 'backgroundSettingsSet', { closeToTray: 'yes' });
    expect(refused.error).toBe('Keep running in the menu bar must be on or off.');
    const limits = await callApi<{ success: boolean; error?: string }>(page, 'renderQueueLimitsSet', { coresFree: -1 });
    expect(limits.error).toMatch(/this Mac has \d+/);
  });
});
