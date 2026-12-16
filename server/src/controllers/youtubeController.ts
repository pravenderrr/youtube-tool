import type { Request, Response } from 'express';
import { z } from 'zod';
import { youtubeDataService } from '../services/youtubeDataService.js';

function getApiKeyOverride(req: Request): string | undefined {
  const headerKey = req.header('x-youtube-api-key');
  return headerKey && headerKey.trim().length > 0 ? headerKey.trim() : undefined;
}

export const youtubeController = {
  /**
   * GET /api/v1/youtube/channel/playlists?channel=<idOrUrl>
   */
  async findChannelPlaylists(req: Request, res: Response): Promise<void> {
    const schema = z.object({
      channel: z.string().min(1, 'Channel ID or URL is required.'),
    });
    const { channel } = schema.parse(req.query);
    const data = await youtubeDataService.findChannelPlaylists(
      channel,
      getApiKeyOverride(req)
    );
    res.json({ success: true, data });
  },

  /**
   * GET /api/v1/youtube/channel/videos?channel=<idOrUrl>&limit=100
   */
  async getChannelVideos(req: Request, res: Response): Promise<void> {
    const schema = z.object({
      channel: z.string().min(1, 'Channel ID or URL is required.'),
      limit: z.coerce.number().int().min(1).max(500).default(100),
    });
    const { channel, limit } = schema.parse(req.query);
    const data = await youtubeDataService.getChannelVideos(
      channel,
      getApiKeyOverride(req),
      limit
    );
    res.json({ success: true, data });
  },

  /**
   * GET /api/v1/youtube/playlist/videos?playlist=<idOrUrl>&limit=200
   */
  async getPlaylistVideos(req: Request, res: Response): Promise<void> {
    const schema = z.object({
      playlist: z.string().min(1, 'Playlist ID or URL is required.'),
      limit: z.coerce.number().int().min(1).max(500).default(200),
    });
    const { playlist, limit } = schema.parse(req.query);
    const data = await youtubeDataService.getPlaylistVideos(
      playlist,
      getApiKeyOverride(req),
      limit
    );
    res.json({ success: true, data });
  },

  /**
   * GET /api/v1/youtube/video/info?url=<videoUrlOrId>
   */
  async getVideoInfo(req: Request, res: Response): Promise<void> {
    const schema = z.object({
      url: z.string().min(1, 'Video URL or ID is required.'),
    });
    const { url } = schema.parse(req.query);
    const data = await youtubeDataService.getVideoInfo(url);
    res.json({ success: true, data });
  },
};
