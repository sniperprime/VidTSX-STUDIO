// Copy picked files into a folder, never over one that is there. For a caller
// that asks, a file whose bytes are still in iCloud is reported instead of
// copied (AC-009.9); copying it anyway lets the Mac download it first.

import fs from 'fs/promises';
import path from 'path';
import type { FileImportRequest, FileImportResponse } from '../../../shared/ipc/types';
import { isNotDownloaded } from '../../platform/not-downloaded';

export function notDownloadedMessage(files: readonly string[]): string {
  return files.length === 1
    ? `${path.basename(files[0])} isn't on this Mac yet. Download it in Finder, then try again.`
    : `${files.length} files aren't on this Mac yet. Download them in Finder, then try again.`;
}

/** `name.ext`, else `name_1.ext`, `name_2.ext`, ... */
async function freeName(folder: string, fileName: string): Promise<string> {
  const ext = path.extname(fileName);
  const base = path.basename(fileName, ext);
  let candidate = path.join(folder, fileName);
  for (let counter = 1; ; counter++) {
    try {
      await fs.access(candidate);
    } catch {
      return candidate;
    }
    candidate = path.join(folder, `${base}_${counter}${ext}`);
  }
}

export async function importFilesInto(
  request: Pick<FileImportRequest, 'sourcePaths' | 'reportNotDownloaded'>,
  folder: string,
  notDownloaded: (file: string) => Promise<boolean> = isNotDownloaded,
): Promise<FileImportResponse> {
  const importedFiles: string[] = [];
  const waiting: string[] = [];
  for (const source of request.sourcePaths) {
    if (request.reportNotDownloaded && (await notDownloaded(source))) {
      waiting.push(source);
      continue;
    }
    const target = await freeName(folder, path.basename(source));
    await fs.copyFile(source, target);
    importedFiles.push(target);
  }
  return waiting.length === 0
    ? { importedFiles }
    : { importedFiles, notDownloaded: waiting, error: notDownloadedMessage(waiting) };
}
