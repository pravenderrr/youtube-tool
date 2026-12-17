import { Router } from 'express';
import { env } from '../../config/env.js';
import { downloadController } from '../../controllers/downloadController.js';
import { driveController } from '../../controllers/driveController.js';
import { youtubeController } from '../../controllers/youtubeController.js';
import { asyncHandler } from '../../utils/errors.js';

const router = Router();

// Health & capabilities
router.get('/health', (_req, res) => {
  res.json({
    success: true,
    data: {
      status: 'ok',
      environment: env.NODE_ENV,
      youtubeApiConfigured: env.isYouTubeApiConfigured,
      googleDriveConfigured: env.isGoogleDriveConfigured,
      downloadDir: env.DOWNLOAD_DIR,
    },
  });
});

router.get('/drive/callback', asyncHandler(driveController.callback));

// YouTube Data API & Inspection
router.post('/youtube/resolve', asyncHandler(youtubeController.resolveUrl));
router.get('/youtube/channel/playlists', asyncHandler(youtubeController.findChannelPlaylists));
router.get('/youtube/channel/videos', asyncHandler(youtubeController.getChannelVideos));
router.get('/youtube/playlist/videos', asyncHandler(youtubeController.getPlaylistVideos));
router.get('/youtube/video/info', asyncHandler(youtubeController.getVideoInfo));

// Downloads & Queue Management
router.get('/downloads', asyncHandler(downloadController.list));
router.get('/downloads/events', downloadController.events);
router.post('/downloads/video', asyncHandler(downloadController.enqueueVideo));
router.post('/downloads/playlist', asyncHandler(downloadController.enqueuePlaylist));
router.post('/downloads/channel', asyncHandler(downloadController.enqueueChannel));
router.post('/downloads/:id/cancel', asyncHandler(downloadController.cancel));
router.post('/downloads/:id/retry', asyncHandler(downloadController.retry));
router.delete('/downloads/finished', asyncHandler(downloadController.clearFinished));
router.get('/downloads/:id/file', asyncHandler(downloadController.downloadFile));

// Google Drive OAuth & Integration
router.get('/drive/status', asyncHandler(driveController.status));
router.post('/drive/config', asyncHandler(driveController.saveConfig));
router.post('/drive/folder', asyncHandler(driveController.saveFolder));
router.get('/drive/auth-url', asyncHandler(driveController.authUrl));
router.get('/drive/files', asyncHandler(driveController.listFiles));
router.post('/drive/disconnect', asyncHandler(driveController.disconnect));

export default router;
