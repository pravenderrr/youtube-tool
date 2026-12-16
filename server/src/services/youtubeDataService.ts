import { google, youtube_v3 } from 'googleapis';
import { ClientType, Innertube } from 'youtubei.js';
import { env } from '../config/env.js';
import type {
  VideoResolution,
  VideoResolutionOption,
  YouTubeChannelInfo,
  YouTubePlaylist,
  YouTubeVideoSummary,
} from '../types/youtube.js';
import { ExternalApiError, NotFoundError, ValidationError } from '../utils/errors.js';
import { formatIsoDuration, formatSeconds } from '../utils/fileUtils.js';
import {
  parseChannelInput,
  parsePlaylistId,
  parseVideoId,
} from '../utils/youtubeUrlParser.js';

const RESOLUTION_ORDER: VideoResolution[] = [
  '2160p',
  '1440p',
  '1080p',
  '720p',
  '480p',
  '360p',
  'audio_only',
];

function createYouTubeClient(apiKeyOverride?: string): youtube_v3.Youtube {
  const apiKey = (apiKeyOverride ?? env.YOUTUBE_API_KEY).trim();
  if (!apiKey) {
    throw new ValidationError(
      'YouTube Data API key is not configured. Add YOUTUBE_API_KEY to server/.env or set it in Settings.'
    );
  }
  return google.youtube({ version: 'v3', auth: apiKey });
}

function pickBestThumbnail(
  thumbnails?: youtube_v3.Schema$ThumbnailDetails
): string {
  return (
    thumbnails?.maxres?.url ??
    thumbnails?.standard?.url ??
    thumbnails?.high?.url ??
    thumbnails?.medium?.url ??
    thumbnails?.default?.url ??
    ''
  );
}

export const youtubeDataService = {
  /**
   * Resolves a YouTube channel URL, @handle, username, or UC... ID into full channel metadata.
   */
  async resolveChannel(
    channelInput: string,
    apiKeyOverride?: string
  ): Promise<YouTubeChannelInfo> {
    const youtube = createYouTubeClient(apiKeyOverride);
    const parsed = parseChannelInput(channelInput);

    try {
      let channelItem: youtube_v3.Schema$Channel | undefined;

      if (parsed.type === 'id') {
        const res = await youtube.channels.list({
          part: ['snippet', 'statistics', 'contentDetails'],
          id: [parsed.value],
          maxResults: 1,
        });
        channelItem = res.data.items?.[0];
      } else if (parsed.type === 'handle') {
        const res = await youtube.channels.list({
          part: ['snippet', 'statistics', 'contentDetails'],
          forHandle: parsed.value,
          maxResults: 1,
        });
        channelItem = res.data.items?.[0];
      } else if (parsed.type === 'username') {
        const res = await youtube.channels.list({
          part: ['snippet', 'statistics', 'contentDetails'],
          forUsername: parsed.value,
          maxResults: 1,
        });
        channelItem = res.data.items?.[0];
      }

      // Fallback for /c/customUrl or vanity URLs using search.list
      if (!channelItem) {
        const searchRes = await youtube.search.list({
          part: ['snippet'],
          q: parsed.value,
          type: ['channel'],
          maxResults: 1,
        });
        const foundChannelId = searchRes.data.items?.[0]?.snippet?.channelId;
        if (foundChannelId) {
          const detailRes = await youtube.channels.list({
            part: ['snippet', 'statistics', 'contentDetails'],
            id: [foundChannelId],
            maxResults: 1,
          });
          channelItem = detailRes.data.items?.[0];
        }
      }

      if (!channelItem || !channelItem.id) {
        throw new NotFoundError(`No YouTube channel found for "${channelInput}".`);
      }

      return {
        id: channelItem.id,
        title: channelItem.snippet?.title ?? 'Untitled Channel',
        description: channelItem.snippet?.description ?? '',
        customUrl: channelItem.snippet?.customUrl ?? undefined,
        thumbnailUrl: pickBestThumbnail(channelItem.snippet?.thumbnails),
        subscriberCount: channelItem.statistics?.subscriberCount ?? undefined,
        videoCount: channelItem.statistics?.videoCount ?? undefined,
        viewCount: channelItem.statistics?.viewCount ?? undefined,
        uploadsPlaylistId:
          channelItem.contentDetails?.relatedPlaylists?.uploads ?? undefined,
      };
    } catch (error) {
      if (error instanceof NotFoundError || error instanceof ValidationError) {
        throw error;
      }
      const message =
        error instanceof Error ? error.message : 'Failed to query YouTube Data API.';
      throw new ExternalApiError(`YouTube API error: ${message}`);
    }
  },

  /**
   * Finds all public playlists belonging to a YouTube channel (by channel ID or URL).
   */
  async findChannelPlaylists(
    channelInput: string,
    apiKeyOverride?: string
  ): Promise<{ channel: YouTubeChannelInfo; playlists: YouTubePlaylist[] }> {
    const channel = await this.resolveChannel(channelInput, apiKeyOverride);
    const youtube = createYouTubeClient(apiKeyOverride);

    const playlists: YouTubePlaylist[] = [];
    let pageToken: string | undefined;

    try {
      do {
        const res = await youtube.playlists.list({
          part: ['snippet', 'contentDetails'],
          channelId: channel.id,
          maxResults: 50,
          pageToken,
        });

        for (const item of res.data.items ?? []) {
          if (!item.id) continue;
          playlists.push({
            id: item.id,
            title: item.snippet?.title ?? 'Untitled Playlist',
            description: item.snippet?.description ?? '',
            thumbnailUrl: pickBestThumbnail(item.snippet?.thumbnails),
            itemCount: item.contentDetails?.itemCount ?? 0,
            publishedAt: item.snippet?.publishedAt ?? '',
            channelId: channel.id,
            channelTitle: channel.title,
            url: `https://www.youtube.com/playlist?list=${item.id}`,
          });
        }

        pageToken = res.data.nextPageToken ?? undefined;
      } while (pageToken && playlists.length < 500);

      return { channel, playlists };
    } catch (error) {
      if (error instanceof ValidationError) throw error;
      const message =
        error instanceof Error ? error.message : 'Failed to fetch channel playlists.';
      throw new ExternalApiError(`YouTube API error: ${message}`);
    }
  },

  /**
   * Fetches all videos in a playlist (supports both YouTube Data API and ytdl fallback).
   */
  async getPlaylistVideos(
    playlistInput: string,
    apiKeyOverride?: string,
    maxItems = 200
  ): Promise<{
    playlistId: string;
    playlistTitle: string;
    channelTitle: string;
    videos: YouTubeVideoSummary[];
  }> {
    const playlistId = parsePlaylistId(playlistInput);
    const youtube = createYouTubeClient(apiKeyOverride);

    try {
      const playlistMeta = await youtube.playlists.list({
        part: ['snippet'],
        id: [playlistId],
        maxResults: 1,
      });

      const playlistSnippet = playlistMeta.data.items?.[0]?.snippet;
      const playlistTitle = playlistSnippet?.title ?? `Playlist ${playlistId}`;
      const channelTitle = playlistSnippet?.channelTitle ?? 'YouTube Channel';

      const rawItems: Array<{
        videoId: string;
        title: string;
        description: string;
        thumbnailUrl: string;
        channelTitle: string;
        publishedAt?: string;
      }> = [];

      let pageToken: string | undefined;
      do {
        const res = await youtube.playlistItems.list({
          part: ['snippet', 'contentDetails'],
          playlistId,
          maxResults: 50,
          pageToken,
        });

        for (const item of res.data.items ?? []) {
          const videoId = item.contentDetails?.videoId ?? item.snippet?.resourceId?.videoId;
          const title = item.snippet?.title ?? '';
          if (!videoId || title === 'Deleted video' || title === 'Private video') {
            continue;
          }
          rawItems.push({
            videoId,
            title,
            description: item.snippet?.description ?? '',
            thumbnailUrl: pickBestThumbnail(item.snippet?.thumbnails),
            channelTitle: item.snippet?.videoOwnerChannelTitle ?? channelTitle,
            publishedAt: item.contentDetails?.videoPublishedAt ?? item.snippet?.publishedAt ?? undefined,
          });
        }

        pageToken = res.data.nextPageToken ?? undefined;
      } while (pageToken && rawItems.length < maxItems);

      // Enrich with video durations in batches of 50
      const durationMap = new Map<string, { seconds: number; label: string }>();
      for (let i = 0; i < rawItems.length; i += 50) {
        const batchIds = rawItems.slice(i, i + 50).map((v) => v.videoId);
        const videosRes = await youtube.videos.list({
          part: ['contentDetails'],
          id: batchIds,
        });
        for (const v of videosRes.data.items ?? []) {
          if (v.id && v.contentDetails?.duration) {
            durationMap.set(v.id, formatIsoDuration(v.contentDetails.duration));
          }
        }
      }

      const videos: YouTubeVideoSummary[] = rawItems.map((item) => {
        const dur = durationMap.get(item.videoId);
        return {
          id: item.videoId,
          title: item.title,
          description: item.description,
          thumbnailUrl: item.thumbnailUrl,
          durationSeconds: dur?.seconds,
          durationLabel: dur?.label,
          channelTitle: item.channelTitle,
          publishedAt: item.publishedAt,
          url: `https://www.youtube.com/watch?v=${item.videoId}`,
        };
      });

      return { playlistId, playlistTitle, channelTitle, videos };
    } catch (error) {
      if (error instanceof ValidationError) throw error;
      const message =
        error instanceof Error ? error.message : 'Failed to fetch playlist videos.';
      throw new ExternalApiError(`YouTube API error: ${message}`);
    }
  },

  /**
   * Fetches all uploaded videos for an entire channel via its uploads playlist.
   */
  async getChannelVideos(
    channelInput: string,
    apiKeyOverride?: string,
    maxItems = 200
  ): Promise<{ channel: YouTubeChannelInfo; videos: YouTubeVideoSummary[] }> {
    const channel = await this.resolveChannel(channelInput, apiKeyOverride);
    if (!channel.uploadsPlaylistId) {
      throw new NotFoundError('This channel does not expose an uploads playlist.');
    }
    const { videos } = await this.getPlaylistVideos(
      channel.uploadsPlaylistId,
      apiKeyOverride,
      maxItems
    );
    return { channel, videos };
  },

  /**
   * Fetches detailed video metadata and available download resolutions via youtubei.js (ANDROID client).
   */
  async getVideoInfo(videoInput: string): Promise<YouTubeVideoSummary> {
    const videoId = parseVideoId(videoInput);
    const url = `https://www.youtube.com/watch?v=${videoId}`;

    try {
      const yt = await Innertube.create({ client_type: ClientType.ANDROID });
      const info = await yt.getBasicInfo(videoId);
      const details = info.basic_info;
      const streaming = info.streaming_data;

      const allFormats = [
        ...(streaming?.formats ?? []),
        ...(streaming?.adaptive_formats ?? []),
      ];

      const availableMap = new Map<VideoResolution, VideoResolutionOption>();

      for (const format of allFormats) {
        if (format.has_video && format.quality_label) {
          const normalized = format.quality_label.replace(/p\d+$/, 'p') as VideoResolution;
          if (RESOLUTION_ORDER.includes(normalized)) {
            const existing = availableMap.get(normalized);
            const size = format.content_length ? Number(format.content_length) : undefined;
            if (!existing || (format.has_audio && !existing.hasAudio)) {
              availableMap.set(normalized, {
                resolution: normalized,
                label: normalized.toUpperCase(),
                formatLabel: format.has_audio
                  ? `${normalized} (MP4 with Audio)`
                  : `${normalized} (Video Stream)`,
                hasAudio: Boolean(format.has_audio),
                filesizeApproxBytes: size,
              });
            }
          }
        }
      }

      const audioFormat = allFormats.find((f) => f.has_audio && !f.has_video);
      if (audioFormat) {
        availableMap.set('audio_only', {
          resolution: 'audio_only',
          label: 'Audio Only',
          formatLabel: `Audio (${Math.round((audioFormat.bitrate ?? 128000) / 1000)} kbps)`,
          hasAudio: true,
          filesizeApproxBytes: audioFormat.content_length
            ? Number(audioFormat.content_length)
            : undefined,
        });
      }

      const availableResolutions: VideoResolutionOption[] = [
        {
          resolution: 'highest',
          label: 'Best Available',
          formatLabel: 'Auto-select highest compatible quality',
          hasAudio: true,
        },
        ...RESOLUTION_ORDER.map((res) => availableMap.get(res)).filter(
          (opt): opt is VideoResolutionOption => Boolean(opt)
        ),
      ];

      const bestThumb =
        details.thumbnail?.[0]?.url ??
        `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

      const durationSeconds = Number(details.duration ?? 0);

      return {
        id: videoId,
        title: details.title ?? `YouTube Video (${videoId})`,
        description: details.short_description ?? '',
        thumbnailUrl: bestThumb,
        durationSeconds,
        durationLabel: formatSeconds(durationSeconds),
        channelTitle: details.author ?? 'YouTube Creator',
        channelId: details.channel_id,
        url,
        availableResolutions,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to fetch video metadata.';
      throw new ExternalApiError(`Failed to inspect video "${videoId}": ${message}`);
    }
  },
};
