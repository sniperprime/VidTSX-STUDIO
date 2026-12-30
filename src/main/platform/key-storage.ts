/**
 * Where an API key may be written when the OS cannot encrypt it (SEC-04).
 *
 * On macOS the key store is the Keychain, and the user can refuse the app access
 * to it. Saving then fails instead of writing the key as plain text. Windows
 * keeps the older behaviour: the value is saved as it is.
 */

export const KEY_STORAGE_MESSAGE =
  "The Mac Keychain isn't available, so nothing was saved. Quit VidTSX Studio, open it again, and allow Keychain access if macOS asks.";

export class KeyStorageError extends Error {
  constructor() {
    super(KEY_STORAGE_MESSAGE);
    this.name = 'KeyStorageError';
  }
}

export function requiresKeystore(platform: NodeJS.Platform): boolean {
  return platform === 'darwin';
}

/**
 * Run a save the app makes on its own (startup seeding and migrations). A refused
 * save leaves the stored value as it was and must not stop startup. Every other
 * error still throws.
 *
 * Returns true when the value was saved.
 */
export async function saveUnlessKeystoreRefuses(save: () => void | Promise<void>): Promise<boolean> {
  try {
    await save();
    return true;
  } catch (err) {
    if (err instanceof KeyStorageError) return false;
    throw err;
  }
}
