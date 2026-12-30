// SEC-04 at startup: with the Mac Keychain refused, the saves the app makes on
// its own (migrations and engine seeding) are refused too. Startup goes on, the
// engines still register, and no stored key is overwritten.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  available: false,
  legacyJson: null as string | null,
  renamed: [] as string[],
  llm: [] as string[],
  stt: [] as string[],
}));

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/keystore-startup-test', isReady: () => true, isPackaged: false },
  safeStorage: {
    isEncryptionAvailable: () => h.available,
    encryptString: (plain: string) => Buffer.from(`sealed:${plain}`, 'utf8'),
    decryptString: (buf: Buffer) => {
      const text = buf.toString('utf8');
      if (!h.available || !text.startsWith('sealed:')) throw new Error('bad ciphertext');
      return text.slice('sealed:'.length);
    },
  },
}));

// The same in-memory stand-in for better-sqlite3 as settings-db.test.ts, plus COUNT.
vi.mock('better-sqlite3', () => {
  class FakeDatabase {
    rows = new Map<string, string>();
    pragma(): void {}
    exec(): void {}
    close(): void {}
    transaction<T>(fn: (arg: T) => void) {
      return (arg: T) => fn(arg);
    }
    prepare(sql: string) {
      const rows = this.rows;
      if (sql.startsWith('INSERT')) return { run: (key: string, value: string) => rows.set(key, value) };
      if (sql.startsWith('DELETE')) return { run: (key: string) => rows.delete(key) };
      if (sql.includes('COUNT(*)')) return { get: () => ({ n: rows.size }) };
      if (sql.includes('WHERE key')) {
        return { get: (key: string) => (rows.has(key) ? { value: rows.get(key)! } : undefined) };
      }
      return { all: () => [...rows.entries()].map(([key, value]) => ({ key, value })) };
    }
  }
  return { default: FakeDatabase };
});

vi.mock('fs/promises', () => {
  const api = {
    readFile: async (): Promise<string> => {
      if (h.legacyJson === null) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
      return h.legacyJson;
    },
    rename: async (_from: string, to: string): Promise<void> => void h.renamed.push(to),
  };
  return { default: api, ...api };
});

vi.mock('../../engine', async () => {
  const { PROVIDER_PRESETS } = await vi.importActual<typeof import('../../engine/presets')>('../../engine/presets');
  return {
    PROVIDER_PRESETS,
    llmEngine: {
      register: (config: { id: string }) => void h.llm.push(config.id),
      switchProvider: () => undefined,
      getProviders: () => h.llm,
      getActiveProvider: () => undefined,
    },
  };
});

vi.mock('../../transcription-engine', async () => {
  const presets = await vi.importActual<typeof import('../../transcription-engine/presets')>(
    '../../transcription-engine/presets',
  );
  return {
    ...presets,
    transcriptionEngine: {
      register: (config: { id: string }) => void h.stt.push(config.id),
      unregister: () => undefined,
      getProviders: () => [],
    },
  };
});

import { closeDb, getDb, getValue, migrateSensitiveSettings, setValue } from './settings-db';
import { migrateProviderSettings, migrateSettings } from './settings-migrate';
import { initLLMEngine } from './llm-init';
import { initSttEngine } from './stt/stt-init';

const SEALED = JSON.stringify('enc.v1:' + Buffer.from('sealed:{"fal":"fal-old"}').toString('base64'));
const PLAIN_LLM = JSON.stringify([{ id: 'openrouter', apiKey: 'sk-or-legacy', enabled: true }]);

function seedRow(key: string, text: string): void {
  getDb().prepare('INSERT INTO app_settings (key, value) VALUES (?, ?)').run(key, text);
}

function rawValue(key: string): string | undefined {
  return (getDb().prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as { value: string } | undefined)
    ?.value;
}

/** app-main's order. */
async function startUp(): Promise<void> {
  await migrateSettings();
  await migrateProviderSettings();
  migrateSensitiveSettings();
  await initLLMEngine();
  await initSttEngine();
}

const realPlatform = process.platform;

beforeEach(() => {
  Object.defineProperty(process, 'platform', { value: 'darwin' });
  h.available = false;
  h.legacyJson = null;
  h.renamed.length = 0;
  h.llm.length = 0;
  h.stt.length = 0;
});

afterEach(() => {
  Object.defineProperty(process, 'platform', { value: realPlatform });
  closeDb();
});

describe('startup on macOS without the Keychain', () => {
  it('a new install starts, registers the engines and writes no protected row', async () => {
    await expect(startUp()).resolves.toBeUndefined();
    expect(h.stt).toContain('local-whisper');
    expect(h.llm.length).toBeGreaterThan(0);
    for (const key of ['providerCredentials', 'sttProviders', 'llmProviders']) expect(rawValue(key)).toBeUndefined();
  });

  it('encrypted keys from before stay byte for byte', async () => {
    seedRow('providerCredentials', SEALED);
    seedRow('sttProviders', SEALED);
    await startUp();
    expect(rawValue('providerCredentials')).toBe(SEALED);
    expect(rawValue('sttProviders')).toBe(SEALED);
    expect(h.stt).toContain('local-whisper');
  });

  it('encrypted keys are not replaced when the Keychain works but cannot open them', async () => {
    h.available = true;
    const foreign = JSON.stringify('enc.v1:' + Buffer.from('other-user').toString('base64'));
    seedRow('providerCredentials', foreign);
    seedRow('sttProviders', foreign);
    await startUp();
    expect(rawValue('providerCredentials')).toBe(foreign);
    expect(rawValue('sttProviders')).toBe(foreign);
  });

  it('plaintext keys from before are left in place and still registered', async () => {
    seedRow('llmProviders', PLAIN_LLM);
    await startUp();
    expect(rawValue('llmProviders')).toBe(PLAIN_LLM);
    expect(rawValue('providerCredentials')).toBeUndefined();
    expect(h.llm).toContain('openrouter');
  });

  it('a one-time model migration is not marked done while its save is refused', async () => {
    seedRow('llmProviders', PLAIN_LLM);
    await startUp();
    expect(rawValue('llmDefaultModelMigratedV1')).toBeUndefined();
    h.available = true;
    await startUp();
    expect(rawValue('llmDefaultModelMigratedV1')).toBe('true');
  });

  it('an old settings.json brings its other settings and is not retired', async () => {
    h.legacyJson = JSON.stringify({ whisperModel: 'small', llmProviders: [{ id: 'kimi', apiKey: 'sk-kimi' }] });
    await expect(migrateSettings()).resolves.toBeUndefined();
    expect(rawValue('whisperModel')).toBe('"small"');
    expect(rawValue('llmProviders')).toBeUndefined();
    expect(h.renamed).toEqual([]);
  });

  const LEGACY = JSON.stringify({ whisperModel: 'small', llmProviders: [{ id: 'kimi', apiKey: 'sk-kimi' }] });

  it('a later start with the Keychain brings the keys from settings.json and keeps newer settings', async () => {
    h.legacyJson = LEGACY;
    await startUp();
    setValue('whisperModel', 'medium');
    h.available = true;
    await startUp();
    expect(rawValue('llmProviders')).toContain('enc.v1:');
    expect(getValue<{ id: string; apiKey: string }[]>('llmProviders')).toContainEqual(
      expect.objectContaining({ id: 'kimi', apiKey: 'sk-kimi' }),
    );
    expect(getValue('whisperModel')).toBe('medium');
    expect(h.renamed).toHaveLength(1);
    expect(rawValue('macLegacyKeysPending')).toBeUndefined();
  });

  it('a second refused start changes nothing and keeps the file', async () => {
    h.legacyJson = LEGACY;
    await startUp();
    await startUp();
    expect(rawValue('llmProviders')).toBeUndefined();
    expect(h.renamed).toEqual([]);
  });

  it('keys saved since the refusal are not replaced by the old file', async () => {
    h.legacyJson = LEGACY;
    await startUp();
    h.available = true;
    setValue('llmProviders', [{ id: 'kimi', apiKey: 'sk-newer' }]);
    await startUp();
    expect(getValue<{ apiKey: string }[]>('llmProviders')).toContainEqual(expect.objectContaining({ apiKey: 'sk-newer' }));
    expect(h.renamed).toHaveLength(1);
  });
});

describe('startup elsewhere is unchanged', () => {
  it('Windows without a key store seeds the rows in plaintext, as before', async () => {
    Object.defineProperty(process, 'platform', { value: 'win32' });
    await startUp();
    expect(rawValue('providerCredentials')).toBe('{}');
    expect(rawValue('sttProviders')).toContain('local-whisper');
  });
});
