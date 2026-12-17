import type { Request, Response } from 'express';
import fs from 'fs';
import { z } from 'zod';
import { env } from '../config/env.js';
import { downloadEvents, downloadService } from '../services/downloadService.js';
import { youtubeDataService } from '../services/youtubeDataService.js';
import { NotFoundError } from '../utils/errors.js';
import { assertPathInsideDir, sanitizeFilename } from '../utils/fileUtils.js';

const resolutionSchema = z.enum([
  'highest',
  '2160p',
  '1440p',
  '1080p',
  '720p',
  '480p',
  '360p',
  'audio_only',
]);

const destinationSchema = z.enum(['local', 'google_drive']);
const jobIdParamsSchema = z.object({
  id: z.string().uuid('Invalid download job ID.'),
});
const videoIdArraySchema = z
  .array(z.string().regex(/^[A-Za-z0-9_-]{11}$/, 'Invalid YouTube video ID.'))
  .max(500)
  .optional();

function getApiKeyOverride(req: Request): string | undefined {
  const headerKey = req.header('x-youtube-api-key');
  if (!headerKey) return undefined;
  const trimmed = headerKey.trim();
  if (!trimmed) return undefined;
  return z.string().max(128).parse(trimmed);
}

export const downloadController = {
  /**
   * GET /api/v1/downloads
   */
  async list(_req: Request, res: Response): Promise<void> {
    const jobs = downloadService.listJobs();
    res.json({ success: true, data: jobs });
  },

  /**
   * GET /api/v1/downloads/events (Server-Sent Events for live progress)
   */
  events(req: Request, res: Response): void {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const safeWrite = (chunk: string) => {
      if (!res.writableEnded && !res.destroyed) {
        res.write(chunk);
      }
    };

    const snapshot = downloadService.listJobs();
    safeWrite(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`);

    const onUpdate = (job: unknown) => {
      safeWrite(`event: job_update\ndata: ${JSON.stringify(job)}\n\n`);
    };

    downloadEvents.on('job_update', onUpdate);

    const heartbeat = setInterval(() => {
      safeWrite(': heartbeat\n\n');
    }, 20000);

    const cleanup = () => {
      clearInterval(heartbeat);
      downloadEvents.off('job_update', onUpdate);
    };

    req.on('close', cleanup);
    res.on('error', cleanup);
  },

  /**
   * POST /api/v1/downloads/video
   */
  async enqueueVideo(req: Request, res: Response): Promise<void> {
    const schema = z.object({
      videoUrl: z.string().trim().min(1).max(2048),
      resolution: resolutionSchema.default('highest'),
      destination: destinationSchema.default('local'),
      title: z.string().max(300).optional(),
      thumbnailUrl: z.string().url().max(2048).optional(),
    });
    const payload = schema.parse(req.body);
    const jobs = downloadService.enqueueVideos([payload]);
    res.status(201).json({ success: true, data: jobs[0] });
  },

  /**
   * POST /api/v1/downloads/playlist
   */
  async enqueuePlaylist(req: Request, res: Response): Promise<void> {
    const schema = z.object({
      playlistUrlOrId: z.string().trim().min(1).max(2048),
      resolution: resolutionSchema.default('720p'),
      destination: destinationSchema.default('local'),
      videoIds: videoIdArraySchema,
    });
    const payload = schema.parse(req.body);
    const playlistData = await youtubeDataService.getPlaylistVideos(
      payload.playlistUrlOrId,
      getApiKeyOverride(req)
    );

    const selected =
      payload.videoIds && payload.videoIds.length > 0
        ? playlistData.videos.filter((v) => payload.videoIds!.includes(v.id))
        : playlistData.videos;

    const jobs = downloadService.enqueueVideos(
      selected.map((video) => ({
        videoUrl: video.url,
        resolution: payload.resolution,
        destination: payload.destination,
        title: video.title,
        thumbnailUrl: video.thumbnailUrl,
        playlistTitle: playlistData.playlistTitle,
      }))
    );

    res.status(201).json({
      success: true,
      data: {
        playlistTitle: playlistData.playlistTitle,
        queuedCount: jobs.length,
        jobs,
      },
    });
  },

  /**
   * POST /api/v1/downloads/channel
   */
  async enqueueChannel(req: Request, res: Response): Promise<void> {
    const schema = z.object({
      channelUrlOrId: z.string().trim().min(1).max(2048),
      resolution: resolutionSchema.default('720p'),
      destination: destinationSchema.default('local'),
      videoIds: videoIdArraySchema,
      limit: z.coerce.number().int().min(1).max(500).default(100),
    });
    const payload = schema.parse(req.body);
    const channelData = await youtubeDataService.getChannelVideos(
      payload.channelUrlOrId,
      getApiKeyOverride(req),
      payload.limit
    );

    const selected =
      payload.videoIds && payload.videoIds.length > 0
        ? channelData.videos.filter((v) => payload.videoIds!.includes(v.id))
        : channelData.videos;

    const jobs = downloadService.enqueueVideos(
      selected.map((video) => ({
        videoUrl: video.url,
        resolution: payload.resolution,
        destination: payload.destination,
        title: video.title,
        thumbnailUrl: video.thumbnailUrl,
        playlistTitle: channelData.channel.title,
      }))
    );

    res.status(201).json({
      success: true,
      data: {
        channelTitle: channelData.channel.title,
        queuedCount: jobs.length,
        jobs,
      },
    });
  },

  /**
   * POST /api/v1/downloads/:id/cancel
   */
  async cancel(req: Request, res: Response): Promise<void> {
    const { id } = jobIdParamsSchema.parse(req.params);
    const job = downloadService.cancelJob(id);
    res.json({ success: true, data: job });
  },

  /**
   * POST /api/v1/downloads/:id/retry
   */
  async retry(req: Request, res: Response): Promise<void> {
    const { id } = jobIdParamsSchema.parse(req.params);
    const job = downloadService.retryJob(id);
    res.json({ success: true, data: job });
  },

  /**
   * DELETE /api/v1/downloads/finished
   */
  async clearFinished(_req: Request, res: Response): Promise<void> {
    const removed = downloadService.clearFinished();
    res.json({ success: true, data: { removed } });
  },

  /**
   * GET /api/v1/downloads/:id/file
   */
  async downloadFile(req: Request, res: Response): Promise<void> {
    const { id } = jobIdParamsSchema.parse(req.params);
    const job = downloadService.getJob(id);
    if (!job.localFilePath) {
      throw new NotFoundError('Downloaded file is no longer available on disk.');
    }

    const safePath = assertPathInsideDir(env.DOWNLOAD_DIR, job.localFilePath);
    if (!fs.existsSync(safePath)) {
      throw new NotFoundError('Downloaded file is no longer available on disk.');
    }

    const downloadName = sanitizeFilename(job.fileName ?? `${job.title}.mp4`);
    res.download(safePath, downloadName);
  },
};
