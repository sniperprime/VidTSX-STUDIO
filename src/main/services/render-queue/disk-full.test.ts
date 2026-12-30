// AC-009.5: a render that fills the drive stops, leaves no half file, and says
// so plainly. The error texts are the ones seen on a really full drive.

import fsp from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DISK_FULL_MESSAGE, isDiskFull, markOutput, removePartialOutput } from './disk-full';
import { plainRenderError } from './plain-render-error';

const bundleComposition = vi.fn();
const isCaptionComposition = vi.fn();

vi.mock('../../../logging/log-engine', () => ({
  logEngine: { createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }) },
}));
vi.mock('../remotion-renderer', () => ({
  renderComposition: vi.fn(),
  cancelRender: vi.fn(),
  getActiveJobs: vi.fn(() => []),
}));
vi.mock('../remotion-bundler', () => ({
  bundleComposition: (...args: unknown[]) => bundleComposition(...args),
  getBundlerPort: () => 3100,
}));
const detectToneImport = vi.fn((_text: string) => false);
const extractToneAudio = vi.fn();
vi.mock('../tone-audio-extractor', () => ({
  detectToneImport: (text: string) => detectToneImport(text),
  extractToneAudio: (...args: unknown[]) => extractToneAudio(...args),
}));
// Door source (T127) is any file in a "door-sources" folder here.
vi.mock('../door-source-confine', () => ({ isDoorSourceEntry: (p: string) => p.includes('door-sources') }));
vi.mock('../caption-composition', () => ({
  isCaptionComposition: (id: string) => isCaptionComposition(id),
  isBurnInComposition: () => false,
  extractStyleIdFromCompositionId: () => 'style',
  createCaptionEntry: async () => ({ entryPath: 'caption-entry.tsx', cleanup: async () => {} }),
}));
vi.mock('../thumbnail-generator', () => ({ generateThumbnail: vi.fn() }));
vi.mock('../settings', () => ({
  getOutputFolder: vi.fn(),
  getRenderTimeoutSeconds: vi.fn(async () => 600),
  getRenderDefaultCpuUsage: vi.fn(),
  getRenderDefaultGpuBackend: vi.fn(),
  getRenderDefaultHardwareAcceleration: vi.fn(),
}));
vi.mock('../studio/export-engines', () => ({
  cancelStudioExport: vi.fn(() => false),
  readExportContext: vi.fn(),
  runStudioExport: vi.fn(),
}));
vi.mock('../tsx-builder/version-assets', () => ({
  withVersionAssets: vi.fn(async (_p: string, _o: string | null, props: unknown) => props),
}));

vi.mock('./queue-settings', () => ({ totalCores: () => 8 }));
const freeSpace = vi.hoisted(() => ({ bytes: 50 * 1024 ** 3 }));
vi.mock('./free-space', () => ({ readFreeSpace: () => freeSpace.bytes }));

import { runRenderJob, type RenderJobSink } from './run-render-job';
import { renderComposition } from '../remotion-renderer';
import { failureWithKeptVideo } from '../studio/export-engines/keep-rendered-video';

const FFMPEG_FULL = [
  'FFmpeg quit with code 228: ffmpeg version 7.1 Copyright (c) 2000-2024 the FFmpeg developers',
  '  libavutil      59. 39.100 / 59. 39.100',
  '[out#0/mp4 @ 0x7accc20180] Error muxing a packet',
  '[out#0/mp4 @ 0x7accc20180] Task finished with error code: -28 (No space left on device)',
  '[out#0/mp4 @ 0x7accc20180] Error writing trailer: No space left on device',
  'Conversion failed!',
].join('\n');
const NODE_FULL = 'ENOSPC: no space left on device, write';

let dir: string;
beforeAll(async () => { dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'vidtsx-full-')); });
afterAll(() => fsp.rm(dir, { recursive: true, force: true }));
const there = (p: string) => fsp.stat(p).then(() => true, () => false);

describe('a full drive in words', () => {
  it('is recognised from ffmpeg and from Node, and nothing else is', () => {
    expect(isDiskFull(FFMPEG_FULL)).toBe(true);
    expect(isDiskFull(NODE_FULL)).toBe(true);
    expect(isDiskFull('Conversion failed!')).toBe(false);
    expect(isDiskFull(undefined)).toBe(false);
  });

  it('shows one plain sentence on the queue row', () => {
    expect(plainRenderError(FFMPEG_FULL)).toBe(DISK_FULL_MESSAGE);
    expect(plainRenderError(NODE_FULL)).toBe(DISK_FULL_MESSAGE);
  });

  it('still says where a kept Studio video is', () => {
    const kept = 'The rendered video was kept: /Movies/a.rendered-video.mkv';
    const raw = `${kept}\n\nThe export stopped at its last step: No space left on device`;
    expect(plainRenderError(raw)).toBe(`${DISK_FULL_MESSAGE} ${kept}`);
  });
});

describe('a Studio export that fills the drive at its last step', () => {
  it('keeps the rendered video, says the drive is full, and is still recognised', async () => {
    const videoPath = path.join(dir, 'scratch-video.mkv');
    await fsp.writeFile(videoPath, 'frames');
    const outputPath = path.join(dir, 'studio.mp4');
    const failure = await failureWithKeptVideo(new Error(FFMPEG_FULL), {
      jobId: 'j', outputPath, signal: new AbortController().signal, product: { videoPath, audioPath: videoPath },
    });
    const { message } = failure as Error;
    expect(isDiskFull(message)).toBe(true);
    expect(plainRenderError(message)).toBe(`${DISK_FULL_MESSAGE} The rendered video was kept: ${path.join(dir, 'studio.rendered-video.mkv')}`);
  });
});

describe('removePartialOutput', () => {
  it('removes a file the job made', async () => {
    const out = path.join(dir, 'new.mp4');
    const before = await markOutput(out);
    await fsp.writeFile(out, 'half');
    expect(await removePartialOutput(out, before)).toBe(true);
    expect(await there(out)).toBe(false);
  });

  it('removes a file the job wrote over', async () => {
    const out = path.join(dir, 'over.mp4');
    await fsp.writeFile(out, 'the old video');
    const before = await markOutput(out);
    await fsp.writeFile(out, '');
    expect(await removePartialOutput(out, before)).toBe(true);
    expect(await there(out)).toBe(false);
  });

  it('leaves a file the job never touched, and copes with none', async () => {
    const out = path.join(dir, 'old.mp4');
    await fsp.writeFile(out, 'the old video');
    expect(await removePartialOutput(out, await markOutput(out))).toBe(false);
    expect(await fsp.readFile(out, 'utf8')).toBe('the old video');
    const none = path.join(dir, 'none.mp4');
    expect(await removePartialOutput(none, await markOutput(none))).toBe(false);
  });

  it('removes nothing when it could not look before the job', async () => {
    const out = path.join(dir, 'unsure.mp4');
    await fsp.writeFile(out, 'x');
    expect(await removePartialOutput(out, { kind: 'unsure' })).toBe(false);
    expect(await there(out)).toBe(true);
  });
});

describe('runRenderJob on a full drive', () => {
  const sink: RenderJobSink = { progress: vi.fn(), encoderResolved: vi.fn(), thumbnailReady: vi.fn() };
  const run = (outputPath: string, error: string) => {
    vi.mocked(renderComposition).mockImplementation(async (options, _progress, complete) => {
      await fsp.writeFile(options.outputPath, 'half');
      complete({ jobId: 'j', success: false, error });
      return 'j';
    });
    const data = { compositionId: 'A', bundleUrl: 'http://127.0.0.1:1/b', filePath: '', outputPath, width: 2, height: 2, fps: 30 };
    return runRenderJob('j', data as Parameters<typeof runRenderJob>[1], sink, () => false);
  };

  it('fails the job and removes the half file', async () => {
    const out = path.join(dir, 'job.mp4');
    const outcome = await run(out, FFMPEG_FULL);
    expect(outcome.success).toBe(false);
    expect(await there(out)).toBe(false);
  });

  // Seen with the temp drive full: Remotion only says its pipe closed.
  it('calls a failure a full drive when the space ran out while it rendered', async () => {
    const out = path.join(dir, 'pipe.mp4');
    vi.mocked(renderComposition).mockImplementation(async (options, _progress, complete) => {
      await fsp.writeFile(options.outputPath, 'half');
      freeSpace.bytes = 4096;
      complete({ jobId: 'j', success: false, error: 'FFmpeg closed its Remotion shared-memory ACK pipe with 5 frame(s) pending.' });
      return 'j';
    });
    const data = { compositionId: 'A', bundleUrl: 'http://127.0.0.1:1/b', filePath: '', outputPath: out, width: 2, height: 2, fps: 30 };
    const outcome = await runRenderJob('j', data as Parameters<typeof runRenderJob>[1], sink, () => false);
    freeSpace.bytes = 50 * 1024 ** 3;
    expect(plainRenderError(outcome.error)).toBe(DISK_FULL_MESSAGE);
    expect(outcome.error).toContain('ACK pipe');
    expect(await there(out)).toBe(false);
  });

  it('leaves the file alone for any other failure, as before', async () => {
    const out = path.join(dir, 'other.mp4');
    await run(out, 'Conversion failed!');
    expect(await there(out)).toBe(true);
  });
});
