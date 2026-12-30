import { describe, expect, it } from 'vitest';
import { KeyStorageError, KEY_STORAGE_MESSAGE, requiresKeystore, saveUnlessKeystoreRefuses } from './key-storage';

describe('requiresKeystore', () => {
  it('is true on macOS only', () => {
    expect(requiresKeystore('darwin')).toBe(true);
    expect(requiresKeystore('win32')).toBe(false);
    expect(requiresKeystore('linux')).toBe(false);
  });
});

describe('saveUnlessKeystoreRefuses', () => {
  it('reports a save that worked', async () => {
    let saved = 0;
    await expect(saveUnlessKeystoreRefuses(() => void (saved += 1))).resolves.toBe(true);
    expect(saved).toBe(1);
  });

  it('swallows a refusal by the key store, sync or async', async () => {
    const refuse = (): never => {
      throw new KeyStorageError();
    };
    await expect(saveUnlessKeystoreRefuses(refuse)).resolves.toBe(false);
    await expect(saveUnlessKeystoreRefuses(async () => refuse())).resolves.toBe(false);
  });

  it('passes every other error on', async () => {
    const fail = (): never => {
      throw new Error('disk is gone');
    };
    await expect(saveUnlessKeystoreRefuses(fail)).rejects.toThrow('disk is gone');
  });

  it('has a message a person can act on', () => {
    expect(new KeyStorageError().message).toBe(KEY_STORAGE_MESSAGE);
    expect(KEY_STORAGE_MESSAGE).not.toContain('—');
  });
});
