import type {
  ServerHealth,
  YouTubeChannelInfo,
  YouTubePlaylist,
  YouTubeVideoSummary,
} from '../../types/youtube';
import { apiRequest } from './apiClient';

export const youtubeApi = {
  getHealth(): Promise<ServerHealth> {
    return apiRequest<ServerHealth>('/health');
  },

  findChannelPlaylists(channel: string): Promise<{
    channel: YouTubeChannelInfo;
    playlists: YouTubePlaylist[];
  }> {
    const q = encodeURIComponent(channel.trim());
    return apiRequest(`/youtube/channel/playlists?channel=${q}`);
  },

  getChannelVideos(
    channel: string,
    limit = 100
  ): Promise<{
    channel: YouTubeChannelInfo;
    videos: YouTubeVideoSummary[];
  }> {
    const q = encodeURIComponent(channel.trim());
    return apiRequest(`/youtube/channel/videos?channel=${q}&limit=${limit}`);
  },

  getPlaylistVideos(
    playlist: string,
    limit = 200
  ): Promise<{
    playlistId: string;
    playlistTitle: string;
    channelTitle: string;
    videos: YouTubeVideoSummary[];
  }> {
    const q = encodeURIComponent(playlist.trim());
    return apiRequest(`/youtube/playlist/videos?playlist=${q}&limit=${limit}`);
  },

  getVideoInfo(url: string): Promise<YouTubeVideoSummary> {
    const q = encodeURIComponent(url.trim());
    return apiRequest(`/youtube/video/info?url=${q}`);
  },
};
