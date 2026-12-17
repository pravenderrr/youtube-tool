import { EventEmitter } from 'events';
import ffmpegStaticImport from 'ffmpeg-static';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { ClientType, Innertube } from 'youtubei.js';

const ffmpegPath: string | null =
  typeof ffmpegStaticImport === 'string'
    ? ffmpegStaticImport
    : (ffmpegStaticImport as unknown as { default?: string | null })?.default ?? null;
import { env } from '../config/env.js';
import type {
  DownloadDestination,
  DownloadJob,
  VideoResolution,
} from '../types/youtube.js';
import { NotFoundError, UnauthorizedError, ValidationError } from '../utils/errors.js';
import {
  ensureDirSync,
  getUniqueFilePath,
  sanitizeFilename,
} from '../utils/fileUtils.js';
import { logger } from '../utils/logger.js';
import { parseVideoId } from '../utils/youtubeUrlParser.js';
import { ensureYtDlpBinary, YTDlpWrap } from '../utils/ytDlpBinary.js';
import { driveService } from './driveService.js';

export interface EnqueueVideoInput {
  videoUrl: string;
  resolution: VideoResolution;
  destination: DownloadDestination;
  title?: string;
  thumbnailUrl?: string;
  playlistTitle?: string;
}

const jobs = new Map<string, DownloadJob>();
const activeControllers = new Map<string, { abort: () => void }>();
const queue: string[] = [];
let runningCount = 0;

export const downloadEvents = new EventEmitter();

function emitJobUpdate(job: DownloadJob): void {
  downloadEvents.emit('job_update', { ...job });
}

function updateJob(id: string, patch: Partial<DownloadJob>): DownloadJob {
  const existing = jobs.get(id);
  if (!existing) {
    throw new NotFoundError(`Download job "${id}" not found.`);
  }
  const updated: DownloadJob = {
    ...existing,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  jobs.set(id, updated);
  emitJobUpdate(updated);
  return updated;
}

function buildYtDlpFormatSelector(resolution: VideoResolution): {
  formatArg: string;
  ext: string;
  mimeType: string;
  extraArgs: string[];
} {
  if (resolution === 'audio_only') {
    return {
      formatArg: 'bestaudio[ext=m4a]/bestaudio',
      ext: 'm4a',
      mimeType: 'audio/mp4',
      extraArgs: ['-x', '--audio-format', 'm4a'],
    };
  }

  if (resolution === 'highest') {
    return {
      formatArg: 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best',
      ext: 'mp4',
      mimeType: 'video/mp4',
      extraArgs: ['--merge-output-format', 'mp4'],
    };
  }

  const height = Number.parseInt(resolution.replace('p', ''), 10);
  return {
    formatArg: `bestvideo[height<=${height}][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=${height}]+bestaudio/best[height<=${height}]/best`,
    ext: 'mp4',
    mimeType: 'video/mp4',
    extraArgs: ['--merge-output-format', 'mp4'],
  };
}

function parseSizeToBytes(sizeStr?: string): number {
  if (!sizeStr) return 0;
  const match = sizeStr.trim().match(/^([\d.]+)\s*(B|KiB|MiB|GiB|KB|MB|GB)?$/i);
  if (!match) return 0;
  const val = Number(match[1]);
  const unit = (match[2] ?? 'B').toUpperCase();
  const mult: Record<string, number> = {
    B: 1,
    KB: 1000,
    KIB: 1024,
    MB: 1000 * 1000,
    MIB: 1024 * 1024,
    GB: 1000 * 1000 * 1000,
    GIB: 1024 * 1024 * 1024,
  };
  return Math.round(val * (mult[unit] ?? 1));
}

async function processJob(jobId: string): Promise<void> {
  const job = jobs.get(jobId);
  if (!job || job.status === 'cancelled') {
    return;
  }

  try {
    updateJob(jobId, { status: 'fetching_info', progress: 2 });

    const ytDlpPath = await ensureYtDlpBinary();
    const ytDlp = new YTDlpWrap(ytDlpPath);

    // Resolve title & thumbnail quickly if still generic
    let resolvedTitle = job.title;
    let resolvedThumb = job.thumbnailUrl;
    try {
      const yt = await Innertube.create({ client_type: ClientType.IOS });
      const info = await yt.getBasicInfo(job.videoId);
      if (info.basic_info.title) resolvedTitle = info.basic_info.title;
      if (info.basic_info.thumbnail?.[0]?.url) resolvedThumb = info.basic_info.thumbnail[0].url;
    } catch {
      // Non-fatal: yt-dlp still downloads by videoUrl
    }

    const { formatArg, ext, mimeType, extraArgs } = buildYtDlpFormatSelector(
      job.resolution
    );

    const targetDir = job.playlistTitle
      ? path.join(env.DOWNLOAD_DIR, sanitizeFilename(job.playlistTitle))
      : env.DOWNLOAD_DIR;

    const safeTitle = sanitizeFilename(resolvedTitle);
    const localFilePath = getUniqueFilePath(targetDir, safeTitle, ext);
    const fileName = path.basename(localFilePath);

    updateJob(jobId, {
      title: resolvedTitle,
      thumbnailUrl: resolvedThumb,
      fileName,
      localFilePath,
      status: 'downloading',
      progress: 5,
    });

    const args = [
      job.videoUrl,
      '-f',
      formatArg,
      ...extraArgs,
      '--no-playlist',
      '--no-part',
      '-o',
      localFilePath,
    ];

    if (ffmpegPath) {
      args.push('--ffmpeg-location', ffmpegPath);
    }

    await new Promise<void>((resolve, reject) => {
      const emitter = ytDlp.exec(args);

      activeControllers.set(jobId, {
        abort: () => {
          try {
            emitter.ytDlpProcess?.kill('SIGKILL');
          } catch {
            // Ignore kill error
          }
        },
      });

      emitter.on('progress', (prog: { percent?: number; totalSize?: string }) => {
        const current = jobs.get(jobId);
        if (!current || current.status === 'cancelled') return;

        const rawPct = typeof prog.percent === 'number' ? prog.percent : current.progress;
        const pct = Math.min(
          job.destination === 'google_drive' ? 85 : 99,
          Math.max(5, Math.round(rawPct))
        );
        const totalBytes = parseSizeToBytes(prog.totalSize);
        const downloadedBytes =
          totalBytes > 0 ? Math.round((pct / 100) * totalBytes) : current.downloadedBytes;

        updateJob(jobId, {
          progress: pct,
          totalBytes,
          downloadedBytes,
        });
      });

      emitter.on('error', (err: Error) => {
        reject(err);
      });

      emitter.on('close', (code: number | null) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`yt-dlp exited with code ${code}`));
        }
      });
    });

    activeControllers.delete(jobId);

    const afterDownload = jobs.get(jobId);
    if (!afterDownload || afterDownload.status === 'cancelled') {
      if (fs.existsSync(localFilePath)) {
        fs.unlinkSync(localFilePath);
      }
      return;
    }

    if (job.destination === 'google_drive') {
      updateJob(jobId, { status: 'uploading_drive', progress: 90 });
      const driveResult = await driveService.uploadFile(
        localFilePath,
        fileName,
        mimeType
      );
      updateJob(jobId, {
        status: 'completed',
        progress: 100,
        driveFileId: driveResult.fileId,
        driveWebViewLink: driveResult.webViewLink,
      });
    } else {
      const stat = fs.existsSync(localFilePath) ? fs.statSync(localFilePath) : null;
      updateJob(jobId, {
        status: 'completed',
        progress: 100,
        totalBytes: stat?.size ?? afterDownload.totalBytes,
        downloadedBytes: stat?.size ?? afterDownload.downloadedBytes,
      });
    }

    logger.info('DownloadService', `Completed job ${jobId}: ${fileName}`);
  } catch (error) {
    activeControllers.delete(jobId);
    const current = jobs.get(jobId);
    if (current?.status === 'cancelled') {
      return;
    }
    const message = error instanceof Error ? error.message : 'Download failed.';
    logger.error('DownloadService', `Job ${jobId} failed: ${message}`);
    updateJob(jobId, {
      status: 'failed',
      error: message,
    });
  }
}

function drainQueue(): void {
  while (runningCount < env.MAX_CONCURRENT_DOWNLOADS && queue.length > 0) {
    const nextId = queue.shift();
    if (!nextId) break;
    const job = jobs.get(nextId);
    if (!job || job.status === 'cancelled') continue;

    runningCount += 1;
    void processJob(nextId).finally(() => {
      runningCount = Math.max(0, runningCount - 1);
      drainQueue();
    });
  }
}

ensureDirSync(env.DOWNLOAD_DIR);

export const downloadService = {
  enqueueVideos(items: EnqueueVideoInput[]): DownloadJob[] {
    if (items.length === 0) {
      throw new ValidationError('At least one video must be provided to download.');
    }

    const requiresDrive = items.some((i) => i.destination === 'google_drive');
    if (requiresDrive && !driveService.getStatus().connected) {
      throw new UnauthorizedError(
        'Google Drive is selected as the destination, but no Google account is connected.'
      );
    }

    const created: DownloadJob[] = [];
    const now = new Date().toISOString();

    for (const item of items) {
      const videoId = parseVideoId(item.videoUrl);
      const id = uuidv4();
      const job: DownloadJob = {
        id,
        videoId,
        videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
        title: item.title ?? `YouTube Video (${videoId})`,
        thumbnailUrl:
          item.thumbnailUrl ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        resolution: item.resolution,
        destination: item.destination,
        status: 'queued',
        progress: 0,
        downloadedBytes: 0,
        totalBytes: 0,
        playlistTitle: item.playlistTitle,
        createdAt: now,
        updatedAt: now,
      };

      jobs.set(id, job);
      queue.push(id);
      created.push(job);
      emitJobUpdate(job);
    }

    drainQueue();
    return created;
  },

  listJobs(): DownloadJob[] {
    return Array.from(jobs.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  },

  getJob(id: string): DownloadJob {
    const job = jobs.get(id);
    if (!job) {
      throw new NotFoundError(`Download job "${id}" not found.`);
    }
    return job;
  },

  cancelJob(id: string): DownloadJob {
    const job = this.getJob(id);
    const controller = activeControllers.get(id);
    if (controller) {
      controller.abort();
      activeControllers.delete(id);
    }
    const updated = updateJob(id, { status: 'cancelled' });
    if (job.localFilePath && fs.existsSync(job.localFilePath)) {
      try {
        fs.unlinkSync(job.localFilePath);
      } catch {
        // Ignore cleanup errors
      }
    }
    return updated;
  },

  retryJob(id: string): DownloadJob {
    const job = this.getJob(id);
    const updated = updateJob(id, {
      status: 'queued',
      progress: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      error: undefined,
    });
    queue.push(job.id);
    drainQueue();
    return updated;
  },

  clearFinished(): number {
    let removed = 0;
    for (const [id, job] of jobs.entries()) {
      if (['completed', 'failed', 'cancelled'].includes(job.status)) {
        jobs.delete(id);
        removed += 1;
      }
    }
    return removed;
  },
};
