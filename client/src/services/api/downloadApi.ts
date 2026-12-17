import { clientEnv } from '../../config/env';
import type {
  DownloadDestination,
  DownloadJob,
  VideoResolution,
} from '../../types/youtube';
import { apiRequest } from './apiClient';

export const downloadApi = {
  getEventsUrl(): string {
    return `${clientEnv.apiBaseUrl}/downloads/events`;
  },

  getFileDownloadUrl(jobId: string): string {
    return `${clientEnv.apiBaseUrl}/downloads/${encodeURIComponent(jobId)}/file`;
  },

  listJobs(): Promise<DownloadJob[]> {
    return apiRequest<DownloadJob[]>('/downloads');
  },

  enqueueVideo(payload: {
    videoUrl: string;
    resolution: VideoResolution;
    destination: DownloadDestination;
    title?: string;
    thumbnailUrl?: string;
  }): Promise<DownloadJob> {
    return apiRequest<DownloadJob>('/downloads/video', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  enqueuePlaylist(payload: {
    playlistUrlOrId: string;
    resolution: VideoResolution;
    destination: DownloadDestination;
    videoIds?: string[];
  }): Promise<{ playlistTitle: string; queuedCount: number; jobs: DownloadJob[] }> {
    return apiRequest('/downloads/playlist', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  enqueueChannel(payload: {
    channelUrlOrId: string;
    resolution: VideoResolution;
    destination: DownloadDestination;
    videoIds?: string[];
    limit?: number;
  }): Promise<{ channelTitle: string; queuedCount: number; jobs: DownloadJob[] }> {
    return apiRequest('/downloads/channel', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  cancelJob(id: string): Promise<DownloadJob> {
    return apiRequest<DownloadJob>(`/downloads/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
    });
  },

  retryJob(id: string): Promise<DownloadJob> {
    return apiRequest<DownloadJob>(`/downloads/${encodeURIComponent(id)}/retry`, {
      method: 'POST',
    });
  },

  clearFinished(): Promise<{ removed: number }> {
    return apiRequest('/downloads/finished', { method: 'DELETE' });
  },
};
