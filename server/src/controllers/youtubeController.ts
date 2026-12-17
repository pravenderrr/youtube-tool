import type { Request, Response } from 'express';
import { z } from 'zod';
import { youtubeDataService } from '../services/youtubeDataService.js';

function getApiKeyOverride(req: Request): string | undefined {
  const headerKey = req.header('x-youtube-api-key');
  if (!headerKey) return undefined;
  const trimmed = headerKey.trim();
  if (!trimmed) return undefined;
  return z.string().max(128).parse(trimmed);
}

function createDisconnectSignal(_req: Request, res: Response): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableFinished) {
      controller.abort();
    }
  };
  res.on('close', onClose);
  return {
    signal: controller.signal,
    cleanup: () => res.off('close', onClose),
  };
}

export const youtubeController = {
  /**
   * GET /api/v1/youtube/channel/playlists?channel=<idOrUrl>&refresh=false
   */
  async findChannelPlaylists(req: Request, res: Response): Promise<void> {
    const schema = z.object({
      channel: z.string().trim().min(1, 'Channel ID or URL is required.').max(2048),
      refresh: z.coerce.boolean().default(false),
    });
    const { channel, refresh } = schema.parse(req.query);
    const { signal, cleanup } = createDisconnectSignal(req, res);
    try {
      const data = await youtubeDataService.findChannelPlaylists(channel, {
        apiKeyOverride: getApiKeyOverride(req),
        bypassCache: refresh,
        signal,
      });
      res.json({ success: true, data });
    } finally {
      cleanup();
    }
  },

  /**
   * GET /api/v1/youtube/channel/videos?channel=<idOrUrl>&limit=100&refresh=false
   */
  async getChannelVideos(req: Request, res: Response): Promise<void> {
    const schema = z.object({
      channel: z.string().trim().min(1, 'Channel ID or URL is required.').max(2048),
      limit: z.coerce.number().int().min(1).max(500).default(100),
      refresh: z.coerce.boolean().default(false),
    });
    const { channel, limit, refresh } = schema.parse(req.query);
    const { signal, cleanup } = createDisconnectSignal(req, res);
    try {
      const data = await youtubeDataService.getChannelVideos(
        channel,
        {
          apiKeyOverride: getApiKeyOverride(req),
          bypassCache: refresh,
          signal,
        },
        limit
      );
      res.json({ success: true, data });
    } finally {
      cleanup();
    }
  },

  /**
   * GET /api/v1/youtube/playlist/videos?playlist=<idOrUrl>&limit=200&refresh=false
   */
  async getPlaylistVideos(req: Request, res: Response): Promise<void> {
    const schema = z.object({
      playlist: z.string().trim().min(1, 'Playlist ID or URL is required.').max(2048),
      limit: z.coerce.number().int().min(1).max(500).default(200),
      refresh: z.coerce.boolean().default(false),
    });
    const { playlist, limit, refresh } = schema.parse(req.query);
    const { signal, cleanup } = createDisconnectSignal(req, res);
    try {
      const data = await youtubeDataService.getPlaylistVideos(
        playlist,
        {
          apiKeyOverride: getApiKeyOverride(req),
          bypassCache: refresh,
          signal,
        },
        limit
      );
      res.json({ success: true, data });
    } finally {
      cleanup();
    }
  },

  /**
   * GET /api/v1/youtube/video/info?url=<videoUrlOrId>&refresh=false
   */
  async getVideoInfo(req: Request, res: Response): Promise<void> {
    const schema = z.object({
      url: z.string().trim().min(1, 'Video URL or ID is required.').max(2048),
      refresh: z.coerce.boolean().default(false),
    });
    const { url, refresh } = schema.parse(req.query);
    const { signal, cleanup } = createDisconnectSignal(req, res);
    try {
      const data = await youtubeDataService.getVideoInfo(url, {
        bypassCache: refresh,
        signal,
      });
      res.json({ success: true, data });
    } finally {
      cleanup();
    }
  },

  /**
   * POST /api/v1/youtube/resolve
   */
  async resolveUrl(req: Request, res: Response): Promise<void> {
    const schema = z.object({
      url: z.string().trim().min(1, 'YouTube URL, handle, or ID is required.').max(2048),
      forceKind: z.enum(['video', 'playlist']).optional(),
      pageToken: z.string().trim().max(256).optional(),
      refresh: z.boolean().default(false),
    });
    const payload = schema.parse(req.body);
    const { signal, cleanup } = createDisconnectSignal(req, res);
    try {
      const data = await youtubeDataService.resolveYouTubeUrl(payload, {
        apiKeyOverride: getApiKeyOverride(req),
        bypassCache: payload.refresh,
        signal,
      });
      res.json({ success: true, data });
    } finally {
      cleanup();
    }
  },
};
