/**
 * Supported download quality/resolution presets.
 */
export type VideoResolution =
  | 'highest'
  | '2160p'
  | '1440p'
  | '1080p'
  | '720p'
  | '480p'
  | '360p'
  | 'audio_only';

/**
 * Target destination for completed downloads.
 */
export type DownloadDestination = 'local' | 'google_drive';

/**
 * Lifecycle states of a download job.
 */
export type DownloadStatus =
  | 'queued'
  | 'fetching_info'
  | 'downloading'
  | 'uploading_drive'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface YouTubeChannelInfo {
  id: string;
  title: string;
  description: string;
  customUrl?: string;
  thumbnailUrl: string;
  subscriberCount?: string;
  videoCount?: string;
  viewCount?: string;
  uploadsPlaylistId?: string;
}

export interface YouTubePlaylist {
  id: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  itemCount: number;
  publishedAt: string;
  channelId: string;
  channelTitle: string;
  url: string;
}

export interface YouTubeVideoSummary {
  id: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  durationSeconds?: number;
  durationLabel?: string;
  channelTitle: string;
  channelId?: string;
  publishedAt?: string;
  url: string;
  availableResolutions?: VideoResolutionOption[];
}

export interface VideoResolutionOption {
  resolution: VideoResolution;
  label: string;
  formatLabel: string;
  hasAudio: boolean;
  filesizeApproxBytes?: number;
}

export interface DownloadJob {
  id: string;
  videoId: string;
  videoUrl: string;
  title: string;
  thumbnailUrl: string;
  resolution: VideoResolution;
  destination: DownloadDestination;
  status: DownloadStatus;
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
  fileName?: string;
  localFilePath?: string;
  driveFileId?: string;
  driveWebViewLink?: string;
  playlistTitle?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GoogleDriveStatus {
  configured: boolean;
  connected: boolean;
  userEmail?: string;
  userName?: string;
  userAvatar?: string;
  folderName: string;
  folderId?: string;
}

export interface DriveFileSummary {
  id: string;
  name: string;
  size?: string;
  mimeType?: string;
  createdTime?: string;
  webViewLink?: string;
}

export interface ServerHealth {
  status: string;
  environment: string;
  youtubeApiConfigured: boolean;
  googleDriveConfigured: boolean;
  downloadDir: string;
}

export interface YouTubeResolvedPlaylistMeta {
  id: string;
  title: string;
  channelTitle: string;
  itemCount?: number;
  thumbnailUrl?: string;
  url: string;
}

export type YouTubeResolveResponse =
  | {
      detectedKind: 'video';
      hasPlaylist: boolean;
      playlistId?: string;
      video: YouTubeVideoSummary;
    }
  | {
      detectedKind: 'playlist';
      playlist: YouTubeResolvedPlaylistMeta;
      items: YouTubeVideoSummary[];
      nextPageToken?: string;
    }
  | {
      detectedKind: 'channel';
      channel: YouTubeChannelInfo;
      items: YouTubeVideoSummary[];
      nextPageToken?: string;
    };
