import { EventEmitter } from 'events';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { ClientType, Innertube } from 'youtubei.js';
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
import { driveService } from './driveService.js';

export interface EnqueueVideoInput {
  videoUrl: string;
  resolution: VideoResolution;
  destination: DownloadDestination;
  title?: string;
  thumbnailUrl?: string;
  playlistTitle?: string;
}

interface InnertubeFormat {
  url?: string;
  mime_type?: string;
  has_video?: boolean;
  has_audio?: boolean;
  height?: number;
  bitrate?: number;
  content_length?: number;
}

const jobs = new Map<string, DownloadJob>();
const activeControllers = new Map<string, AbortController>();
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

function parseExtAndMime(mimeType?: string, isAudioOnly = false): { ext: string; mime: string } {
  const base = (mimeType ?? '').split(';')[0].trim();
  if (base.includes('webm')) {
    return { ext: 'webm', mime: isAudioOnly ? 'audio/webm' : 'video/webm' };
  }
  if (base.includes('audio/mp4') || isAudioOnly) {
    return { ext: 'm4a', mime: 'audio/mp4' };
  }
  return { ext: 'mp4', mime: 'video/mp4' };
}

function selectFormat(
  formats: InnertubeFormat[],
  adaptiveFormats: InnertubeFormat[],
  resolution: VideoResolution
): { format: InnertubeFormat; ext: string; mimeType: string } {
  const withUrls = [...formats, ...adaptiveFormats].filter((f) => Boolean(f.url));

  if (resolution === 'audio_only') {
    const audioOnly = withUrls
      .filter((f) => f.has_audio && !f.has_video)
      .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
    const bestAudio = audioOnly[0] ?? withUrls.find((f) => f.has_audio);
    if (!bestAudio) {
      throw new Error('No audio format available for this video.');
    }
    const { ext, mime } = parseExtAndMime(bestAudio.mime_type, true);
    return { format: bestAudio, ext, mimeType: mime };
  }

  const combined = withUrls
    .filter((f) => f.has_video && f.has_audio)
    .sort((a, b) => (b.height ?? 0) - (a.height ?? 0));

  if (resolution === 'highest' && combined.length > 0) {
    const best = combined[0];
    const { ext, mime } = parseExtAndMime(best.mime_type);
    return { format: best, ext, mimeType: mime };
  }

  const targetHeight = Number.parseInt(resolution.replace('p', ''), 10);

  // Prefer combined (video+audio) format matching or closest <= targetHeight
  const exactCombined = combined.find((f) => f.height === targetHeight);
  if (exactCombined) {
    const { ext, mime } = parseExtAndMime(exactCombined.mime_type);
    return { format: exactCombined, ext, mimeType: mime };
  }

  const closestCombined =
    combined.find((f) => (f.height ?? 0) <= targetHeight) ?? combined[0];

  if (closestCombined) {
    const { ext, mime } = parseExtAndMime(closestCombined.mime_type);
    return { format: closestCombined, ext, mimeType: mime };
  }

  const anyVideo = withUrls.find((f) => f.has_video);
  if (!anyVideo) {
    throw new Error('No downloadable video stream found for this video.');
  }
  const { ext, mime } = parseExtAndMime(anyVideo.mime_type);
  return { format: anyVideo, ext, mimeType: mime };
}

async function processJob(jobId: string): Promise<void> {
  const job = jobs.get(jobId);
  if (!job || job.status === 'cancelled') {
    return;
  }

  const controller = new AbortController();
  activeControllers.set(jobId, controller);

  try {
    updateJob(jobId, { status: 'fetching_info', progress: 2 });

    const IOS_UA = 'com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X;)';
    const ANDROID_UA = 'com.google.android.youtube/19.29.37 (Linux; U; Android 14) gzip';

    let info: Awaited<ReturnType<Innertube['getBasicInfo']>> | null = null;
    let userAgent = IOS_UA;

    for (const [ct, ua] of [
      [ClientType.IOS, IOS_UA],
      [ClientType.ANDROID, ANDROID_UA],
    ] as const) {
      try {
        const yt = await Innertube.create({ client_type: ct });
        const candidate = await yt.getBasicInfo(job.videoId);
        const all = [
          ...(candidate.streaming_data?.formats ?? []),
          ...(candidate.streaming_data?.adaptive_formats ?? []),
        ];
        if (all.some((f) => Boolean(f.url))) {
          info = candidate;
          userAgent = ua;
          break;
        }
      } catch {
        // Try next client
      }
    }

    if (!info) {
      throw new Error(`No playable streams returned for video "${job.videoId}".`);
    }

    const resolvedTitle = info.basic_info.title || job.title;
    const resolvedThumb = info.basic_info.thumbnail?.[0]?.url ?? job.thumbnailUrl;

    const { format, ext, mimeType } = selectFormat(
      (info.streaming_data?.formats ?? []) as InnertubeFormat[],
      (info.streaming_data?.adaptive_formats ?? []) as InnertubeFormat[],
      job.resolution
    );

    if (!format.url) {
      throw new Error('Stream URL is missing for the selected quality.');
    }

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

    const CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB chunks (YouTube iOS requires Range requests)
    let startByte = 0;
    let totalBytes = Number(format.content_length ?? 0);
    let downloadedBytes = 0;

    const writeStream = fs.createWriteStream(localFilePath);

    try {
      while (true) {
        if (controller.signal.aborted) {
          throw new Error('Download cancelled.');
        }

        const endByte = totalBytes > 0
          ? Math.min(startByte + CHUNK_SIZE - 1, totalBytes - 1)
          : startByte + CHUNK_SIZE - 1;

        const chunkRes = await fetch(format.url, {
          signal: controller.signal,
          headers: {
            'User-Agent': userAgent,
            Range: `bytes=${startByte}-${endByte}`,
          },
        });

        if (!chunkRes.ok && chunkRes.status !== 206) {
          throw new Error(`HTTP ${chunkRes.status} while downloading media stream.`);
        }

        const contentRange = chunkRes.headers.get('content-range');
        if (contentRange) {
          const match = contentRange.match(/\/(\d+)$/);
          if (match) {
            totalBytes = Number(match[1]);
          }
        } else if (totalBytes === 0) {
          const len = Number(chunkRes.headers.get('content-length') ?? 0);
          if (len > 0) totalBytes = len;
        }

        const arrayBuf = await chunkRes.arrayBuffer();
        const buf = Buffer.from(arrayBuf);
        if (buf.length === 0) break;

        await new Promise<void>((res, rej) => {
          writeStream.write(buf, (err) => (err ? rej(err) : res()));
        });

        downloadedBytes += buf.length;
        startByte += buf.length;

        const pct =
          totalBytes > 0
            ? Math.min(
                job.destination === 'google_drive' ? 85 : 99,
                Math.round((downloadedBytes / totalBytes) * 100)
              )
            : 50;

        updateJob(jobId, {
          downloadedBytes,
          totalBytes,
          progress: pct,
        });

        if (totalBytes > 0 && downloadedBytes >= totalBytes) {
          break;
        }
        if (chunkRes.status === 200) {
          break;
        }
      }

      await new Promise<void>((res, rej) => {
        writeStream.end((err?: Error | null) => (err ? rej(err) : res()));
      });
    } catch (err) {
      writeStream.destroy();
      throw err;
    }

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
      updateJob(jobId, {
        status: 'completed',
        progress: 100,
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
