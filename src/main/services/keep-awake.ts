// What keeps the computer awake: a running render and an active download
// (platform/sleep-blocker.ts). A paused render or download lets it sleep.

import { powerSaveBlocker } from 'electron';
import { logEngine } from '../../logging/log-engine';
import { createSleepBlocker, sleepBlockerDeps, type SleepBlocker } from '../platform/sleep-blocker';
import type { DownloadProgress, DownloadStatus } from './download-manager/types';

const ACTIVE_DOWNLOAD: ReadonlySet<DownloadStatus> = new Set<DownloadStatus>(['queued', 'downloading', 'verifying', 'extracting']);

export function createKeepAwake(blocker: SleepBlocker) {
  const renders = new Set<string>();
  const renderKey = (jobId: string) => `render:${jobId}`;
  return {
    renderStarted(jobId: string): void {
      renders.add(jobId);
      blocker.acquire(renderKey(jobId));
    },
    /** Paused or resumed. Ignored once the render has ended. */
    renderHeld(jobId: string, held: boolean): void {
      if (!renders.has(jobId)) return;
      if (held) blocker.release(renderKey(jobId));
      else blocker.acquire(renderKey(jobId));
    },
    renderEnded(jobId: string): void {
      renders.delete(jobId);
      blocker.release(renderKey(jobId));
    },
    download(progress: Pick<DownloadProgress, 'id' | 'status'>): void {
      if (ACTIVE_DOWNLOAD.has(progress.status)) blocker.acquire(`download:${progress.id}`);
      else blocker.release(`download:${progress.id}`);
    },
  };
}

export const keepAwake = createKeepAwake(
  createSleepBlocker({
    ...sleepBlockerDeps(process.platform, {
      start: (type) => powerSaveBlocker.start(type),
      stop: (id) => {
        powerSaveBlocker.stop(id);
      },
    }),
    onError: (err) => logEngine.warn('KeepAwake', 'Could not change the sleep setting', { error: err instanceof Error ? err.message : String(err) }),
  }),
);
