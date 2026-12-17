import type {
  ServerHealth,
  YouTubeChannelInfo,
  YouTubePlaylist,
  YouTubeResolveResponse,
  YouTubeVideoSummary,
} from '../../types/youtube';
import { apiRequest } from './apiClient';

export const youtubeApi = {
  getHealth(signal?: AbortSignal): Promise<ServerHealth> {
    return apiRequest<ServerHealth>('/health', { signal });
  },

  resolveYouTubeUrl(
    payload: {
      url: string;
      forceKind?: 'video' | 'playlist';
      pageToken?: string;
      refresh?: boolean;
    },
    signal?: AbortSignal
  ): Promise<YouTubeResolveResponse> {
    return apiRequest<YouTubeResolveResponse>('/youtube/resolve', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },

  findChannelPlaylists(
    channel: string,
    signal?: AbortSignal
  ): Promise<{
    channel: YouTubeChannelInfo;
    playlists: YouTubePlaylist[];
  }> {
    const q = encodeURIComponent(channel.trim());
    return apiRequest(`/youtube/channel/playlists?channel=${q}`, { signal });
  },

  getChannelVideos(
    channel: string,
    limit = 100,
    signal?: AbortSignal
  ): Promise<{
    channel: YouTubeChannelInfo;
    videos: YouTubeVideoSummary[];
  }> {
    const q = encodeURIComponent(channel.trim());
    return apiRequest(`/youtube/channel/videos?channel=${q}&limit=${limit}`, { signal });
  },

  getPlaylistVideos(
    playlist: string,
    limit = 200,
    signal?: AbortSignal
  ): Promise<{
    playlistId: string;
    playlistTitle: string;
    channelTitle: string;
    videos: YouTubeVideoSummary[];
  }> {
    const q = encodeURIComponent(playlist.trim());
    return apiRequest(`/youtube/playlist/videos?playlist=${q}&limit=${limit}`, { signal });
  },

  getVideoInfo(url: string, signal?: AbortSignal): Promise<YouTubeVideoSummary> {
    const q = encodeURIComponent(url.trim());
    return apiRequest(`/youtube/video/info?url=${q}`, { signal });
  },
};
