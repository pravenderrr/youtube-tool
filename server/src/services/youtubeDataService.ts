import { google, youtube_v3 } from 'googleapis';
import { ClientType, Innertube } from 'youtubei.js';
import { env } from '../config/env.js';
import type {
  VideoResolution,
  VideoResolutionOption,
  YouTubeChannelInfo,
  YouTubePlaylist,
  YouTubeResolvedPlaylistMeta,
  YouTubeResolveResponse,
  YouTubeVideoSummary,
} from '../types/youtube.js';
import { ExternalApiError, NotFoundError, ValidationError } from '../utils/errors.js';
import { formatIsoDuration, formatSeconds } from '../utils/fileUtils.js';
import { logger } from '../utils/logger.js';
import { CachedSingleFlight, TtlLruCache } from '../utils/ttlCache.js';
import {
  classifyYouTubeUrl,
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

const API_TIMEOUT_MS = 15_000;
const MAX_API_RETRIES = 3;

const channelFlight = new CachedSingleFlight<YouTubeChannelInfo>(
  new TtlLruCache(200, 5 * 60 * 1000)
);
const playlistsFlight = new CachedSingleFlight<{
  channel: YouTubeChannelInfo;
  playlists: YouTubePlaylist[];
}>(new TtlLruCache(200, 5 * 60 * 1000));
const playlistVideosFlight = new CachedSingleFlight<{
  playlistId: string;
  playlistTitle: string;
  channelTitle: string;
  videos: YouTubeVideoSummary[];
}>(new TtlLruCache(150, 5 * 60 * 1000));
const videoInfoFlight = new CachedSingleFlight<YouTubeVideoSummary>(
  new TtlLruCache(500, 10 * 60 * 1000)
);
const resolvePageFlight = new CachedSingleFlight<{
  playlist: YouTubeResolvedPlaylistMeta;
  items: YouTubeVideoSummary[];
  nextPageToken?: string;
}>(new TtlLruCache(150, 5 * 60 * 1000));

export interface YouTubeQueryOptions {
  apiKeyOverride?: string;
  bypassCache?: boolean;
  signal?: AbortSignal;
}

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

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new ExternalApiError('Request cancelled by client.', 499);
  }
}

function isTransientApiError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { code?: string | number; status?: number; response?: { status?: number } };
  const status = anyErr.status ?? anyErr.response?.status;
  if (typeof status === 'number' && (status === 429 || status >= 500)) {
    return true;
  }
  const code = String(anyErr.code ?? '');
  return ['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'ENOTFOUND', 'ABORT_ERR'].includes(code);
}

async function withTimeoutAndRetry<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  callerSignal?: AbortSignal
): Promise<T> {
  let lastErr: unknown;

  for (let attempt = 1; attempt <= MAX_API_RETRIES; attempt += 1) {
    assertNotAborted(callerSignal);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
    const onCallerAbort = () => controller.abort();
    callerSignal?.addEventListener('abort', onCallerAbort, { once: true });

    try {
      return await operation(controller.signal);
    } catch (err) {
      lastErr = err;
      if (callerSignal?.aborted) {
        throw new ExternalApiError('Request cancelled by client.', 499);
      }
      if (attempt >= MAX_API_RETRIES || !isTransientApiError(err)) {
        throw err;
      }
      const delayMs = 400 * Math.pow(2, attempt - 1);
      logger.warn(
        'YouTubeDataService',
        `Transient YouTube API error (attempt ${attempt}/${MAX_API_RETRIES}), retrying in ${delayMs}ms`
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    } finally {
      clearTimeout(timer);
      callerSignal?.removeEventListener('abort', onCallerAbort);
    }
  }

  throw lastErr;
}

export const youtubeDataService = {
  /**
   * Resolves a YouTube channel URL, @handle, username, or UC... ID into full channel metadata.
   */
  async resolveChannel(
    channelInput: string,
    options: YouTubeQueryOptions = {}
  ): Promise<YouTubeChannelInfo> {
    const parsed = parseChannelInput(channelInput);
    const cacheKey = `ch:${parsed.type}:${parsed.value.toLowerCase()}`;

    return channelFlight.run(
      cacheKey,
      async () => {
        const youtube = createYouTubeClient(options.apiKeyOverride);
        const channelFields =
          'items(id,snippet(title,description,customUrl,thumbnails),statistics(subscriberCount,videoCount,viewCount),contentDetails(relatedPlaylists/uploads))';

        try {
          let channelItem: youtube_v3.Schema$Channel | undefined;

          if (parsed.type === 'id') {
            const res = await withTimeoutAndRetry(
              (sig) =>
                youtube.channels.list(
                  {
                    part: ['snippet', 'statistics', 'contentDetails'],
                    fields: channelFields,
                    id: [parsed.value],
                    maxResults: 1,
                  },
                  { signal: sig }
                ),
              options.signal
            );
            channelItem = res.data.items?.[0];
          } else if (parsed.type === 'handle') {
            const res = await withTimeoutAndRetry(
              (sig) =>
                youtube.channels.list(
                  {
                    part: ['snippet', 'statistics', 'contentDetails'],
                    fields: channelFields,
                    forHandle: parsed.value,
                    maxResults: 1,
                  },
                  { signal: sig }
                ),
              options.signal
            );
            channelItem = res.data.items?.[0];
          } else if (parsed.type === 'username') {
            const res = await withTimeoutAndRetry(
              (sig) =>
                youtube.channels.list(
                  {
                    part: ['snippet', 'statistics', 'contentDetails'],
                    fields: channelFields,
                    forUsername: parsed.value,
                    maxResults: 1,
                  },
                  { signal: sig }
                ),
              options.signal
            );
            channelItem = res.data.items?.[0];
          }

          // Fallback for /c/customUrl or vanity URLs using search.list
          if (!channelItem) {
            const searchRes = await withTimeoutAndRetry(
              (sig) =>
                youtube.search.list(
                  {
                    part: ['snippet'],
                    fields: 'items(snippet/channelId)',
                    q: parsed.value,
                    type: ['channel'],
                    maxResults: 1,
                  },
                  { signal: sig }
                ),
              options.signal
            );
            const foundChannelId = searchRes.data.items?.[0]?.snippet?.channelId;
            if (foundChannelId) {
              const detailRes = await withTimeoutAndRetry(
                (sig) =>
                  youtube.channels.list(
                    {
                      part: ['snippet', 'statistics', 'contentDetails'],
                      fields: channelFields,
                      id: [foundChannelId],
                      maxResults: 1,
                    },
                    { signal: sig }
                  ),
                options.signal
              );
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
          if (
            error instanceof NotFoundError ||
            error instanceof ValidationError ||
            error instanceof ExternalApiError
          ) {
            throw error;
          }
          const message =
            error instanceof Error ? error.message : 'Failed to query YouTube Data API.';
          throw new ExternalApiError(`YouTube API error: ${message}`);
        }
      },
      { bypassCache: options.bypassCache }
    );
  },

  /**
   * Finds all public playlists belonging to a YouTube channel (by channel ID or URL).
   */
  async findChannelPlaylists(
    channelInput: string,
    optionsOrApiKey?: string | YouTubeQueryOptions
  ): Promise<{ channel: YouTubeChannelInfo; playlists: YouTubePlaylist[] }> {
    const options: YouTubeQueryOptions =
      typeof optionsOrApiKey === 'string'
        ? { apiKeyOverride: optionsOrApiKey }
        : (optionsOrApiKey ?? {});

    const channel = await this.resolveChannel(channelInput, options);
    const cacheKey = `pls:${channel.id}`;

    return playlistsFlight.run(
      cacheKey,
      async () => {
        const youtube = createYouTubeClient(options.apiKeyOverride);
        const playlists: YouTubePlaylist[] = [];
        let pageToken: string | undefined;

        try {
          do {
            assertNotAborted(options.signal);
            const res = await withTimeoutAndRetry(
              (sig) =>
                youtube.playlists.list(
                  {
                    part: ['snippet', 'contentDetails'],
                    fields:
                      'nextPageToken,items(id,snippet(title,description,thumbnails,publishedAt),contentDetails/itemCount)',
                    channelId: channel.id,
                    maxResults: 50,
                    pageToken,
                  },
                  { signal: sig }
                ),
              options.signal
            );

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
          if (error instanceof ValidationError || error instanceof ExternalApiError) {
            throw error;
          }
          const message =
            error instanceof Error ? error.message : 'Failed to fetch channel playlists.';
          throw new ExternalApiError(`YouTube API error: ${message}`);
        }
      },
      { bypassCache: options.bypassCache }
    );
  },

  /**
   * Fetches all videos in a playlist with batched duration lookups (50 IDs/request).
   */
  async getPlaylistVideos(
    playlistInput: string,
    optionsOrApiKey?: string | YouTubeQueryOptions,
    maxItems = 200
  ): Promise<{
    playlistId: string;
    playlistTitle: string;
    channelTitle: string;
    videos: YouTubeVideoSummary[];
  }> {
    const options: YouTubeQueryOptions =
      typeof optionsOrApiKey === 'string'
        ? { apiKeyOverride: optionsOrApiKey }
        : (optionsOrApiKey ?? {});

    const playlistId = parsePlaylistId(playlistInput);
    const cacheKey = `plv:${playlistId}:${maxItems}`;

    return playlistVideosFlight.run(
      cacheKey,
      async () => {
        const youtube = createYouTubeClient(options.apiKeyOverride);

        try {
          const playlistMeta = await withTimeoutAndRetry(
            (sig) =>
              youtube.playlists.list(
                {
                  part: ['snippet'],
                  fields: 'items(snippet(title,channelTitle))',
                  id: [playlistId],
                  maxResults: 1,
                },
                { signal: sig }
              ),
            options.signal
          );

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
            assertNotAborted(options.signal);
            const res = await withTimeoutAndRetry(
              (sig) =>
                youtube.playlistItems.list(
                  {
                    part: ['snippet', 'contentDetails'],
                    fields:
                      'nextPageToken,items(snippet(title,description,thumbnails,videoOwnerChannelTitle,publishedAt,resourceId/videoId),contentDetails(videoId,videoPublishedAt))',
                    playlistId,
                    maxResults: 50,
                    pageToken,
                  },
                  { signal: sig }
                ),
              options.signal
            );

            for (const item of res.data.items ?? []) {
              const videoId =
                item.contentDetails?.videoId ?? item.snippet?.resourceId?.videoId;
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
                publishedAt:
                  item.contentDetails?.videoPublishedAt ??
                  item.snippet?.publishedAt ??
                  undefined,
              });
            }

            pageToken = res.data.nextPageToken ?? undefined;
          } while (pageToken && rawItems.length < maxItems);

          // Enrich with video durations in batches of 50 (YouTube Data API max per request)
          const durationMap = new Map<string, { seconds: number; label: string }>();
          for (let i = 0; i < rawItems.length; i += 50) {
            assertNotAborted(options.signal);
            const batchIds = rawItems.slice(i, i + 50).map((v) => v.videoId);
            const videosRes = await withTimeoutAndRetry(
              (sig) =>
                youtube.videos.list(
                  {
                    part: ['contentDetails'],
                    fields: 'items(id,contentDetails/duration)',
                    id: batchIds,
                  },
                  { signal: sig }
                ),
              options.signal
            );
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
          if (error instanceof ValidationError || error instanceof ExternalApiError) {
            throw error;
          }
          const message =
            error instanceof Error ? error.message : 'Failed to fetch playlist videos.';
          throw new ExternalApiError(`YouTube API error: ${message}`);
        }
      },
      { bypassCache: options.bypassCache }
    );
  },

  /**
   * Fetches all uploaded videos for an entire channel via its uploads playlist.
   */
  async getChannelVideos(
    channelInput: string,
    optionsOrApiKey?: string | YouTubeQueryOptions,
    maxItems = 200
  ): Promise<{ channel: YouTubeChannelInfo; videos: YouTubeVideoSummary[] }> {
    const options: YouTubeQueryOptions =
      typeof optionsOrApiKey === 'string'
        ? { apiKeyOverride: optionsOrApiKey }
        : (optionsOrApiKey ?? {});

    const channel = await this.resolveChannel(channelInput, options);
    if (!channel.uploadsPlaylistId) {
      throw new NotFoundError('This channel does not expose an uploads playlist.');
    }
    const { videos } = await this.getPlaylistVideos(
      channel.uploadsPlaylistId,
      options,
      maxItems
    );
    return { channel, videos };
  },

  /**
   * Fetches detailed video metadata and available download resolutions via youtubei.js (iOS client).
   */
  async getVideoInfo(
    videoInput: string,
    options: YouTubeQueryOptions = {}
  ): Promise<YouTubeVideoSummary> {
    const videoId = parseVideoId(videoInput);
    const url = `https://www.youtube.com/watch?v=${videoId}`;

    return videoInfoFlight.run(
      `vid:${videoId}`,
      async () => {
        try {
          assertNotAborted(options.signal);
          const yt = await Innertube.create({ client_type: ClientType.IOS });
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
          if (error instanceof ExternalApiError) throw error;
          const message =
            error instanceof Error ? error.message : 'Unable to fetch video metadata.';
          throw new ExternalApiError(`Failed to inspect video "${videoId}": ${message}`);
        }
      },
      { bypassCache: options.bypassCache }
    );
  },

  /**
   * Fetches a single page (up to 50 items) of a playlist with batched duration enrichment.
   */
  async getPlaylistItemsPage(
    playlistId: string,
    options: YouTubeQueryOptions & { pageToken?: string } = {}
  ): Promise<{
    playlist: YouTubeResolvedPlaylistMeta;
    items: YouTubeVideoSummary[];
    nextPageToken?: string;
  }> {
    const cacheKey = `plp:${playlistId}:${options.pageToken ?? 'first'}`;

    return resolvePageFlight.run(
      cacheKey,
      async () => {
        const youtube = createYouTubeClient(options.apiKeyOverride);

        try {
          const playlistMeta = await withTimeoutAndRetry(
            (sig) =>
              youtube.playlists.list(
                {
                  part: ['snippet', 'contentDetails'],
                  fields:
                    'items(id,snippet(title,channelTitle,thumbnails),contentDetails/itemCount)',
                  id: [playlistId],
                  maxResults: 1,
                },
                { signal: sig }
              ),
            options.signal
          );

          const metaItem = playlistMeta.data.items?.[0];
          const playlistTitle = metaItem?.snippet?.title ?? `Playlist ${playlistId}`;
          const channelTitle = metaItem?.snippet?.channelTitle ?? 'YouTube Channel';

          const itemsRes = await withTimeoutAndRetry(
            (sig) =>
              youtube.playlistItems.list(
                {
                  part: ['snippet', 'contentDetails'],
                  fields:
                    'nextPageToken,items(snippet(title,description,thumbnails,videoOwnerChannelTitle,publishedAt,resourceId/videoId),contentDetails(videoId,videoPublishedAt))',
                  playlistId,
                  maxResults: 50,
                  pageToken: options.pageToken,
                },
                { signal: sig }
              ),
            options.signal
          );

          const rawItems: Array<{
            videoId: string;
            title: string;
            description: string;
            thumbnailUrl: string;
            channelTitle: string;
            publishedAt?: string;
          }> = [];

          for (const item of itemsRes.data.items ?? []) {
            const videoId =
              item.contentDetails?.videoId ?? item.snippet?.resourceId?.videoId;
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
              publishedAt:
                item.contentDetails?.videoPublishedAt ??
                item.snippet?.publishedAt ??
                undefined,
            });
          }

          const durationMap = new Map<string, { seconds: number; label: string }>();
          if (rawItems.length > 0) {
            const batchIds = rawItems.slice(0, 50).map((v) => v.videoId);
            const videosRes = await withTimeoutAndRetry(
              (sig) =>
                youtube.videos.list(
                  {
                    part: ['contentDetails'],
                    fields: 'items(id,contentDetails/duration)',
                    id: batchIds,
                  },
                  { signal: sig }
                ),
              options.signal
            );
            for (const v of videosRes.data.items ?? []) {
              if (v.id && v.contentDetails?.duration) {
                durationMap.set(v.id, formatIsoDuration(v.contentDetails.duration));
              }
            }
          }

          const items: YouTubeVideoSummary[] = rawItems.map((item) => {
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

          return {
            playlist: {
              id: playlistId,
              title: playlistTitle,
              channelTitle,
              itemCount: metaItem?.contentDetails?.itemCount ?? undefined,
              thumbnailUrl: pickBestThumbnail(metaItem?.snippet?.thumbnails),
              url: `https://www.youtube.com/playlist?list=${playlistId}`,
            },
            items,
            nextPageToken: itemsRes.data.nextPageToken ?? undefined,
          };
        } catch (error) {
          if (error instanceof ValidationError || error instanceof ExternalApiError) {
            throw error;
          }
          const message =
            error instanceof Error ? error.message : 'Failed to resolve playlist items.';
          throw new ExternalApiError(`YouTube API error: ${message}`);
        }
      },
      { bypassCache: options.bypassCache }
    );
  },

  /**
   * Unified URL resolver that classifies a YouTube URL/handle/ID and routes
   * to the appropriate cached video, playlist, or channel fetcher.
   */
  async resolveYouTubeUrl(
    input: {
      url: string;
      forceKind?: 'video' | 'playlist';
      pageToken?: string;
      refresh?: boolean;
    },
    options: YouTubeQueryOptions = {}
  ): Promise<YouTubeResolveResponse> {
    const classified = classifyYouTubeUrl(input.url);
    const queryOpts: YouTubeQueryOptions = {
      ...options,
      bypassCache: input.refresh ?? options.bypassCache,
    };

    if (classified.kind === 'video') {
      if (input.forceKind === 'playlist' && classified.playlistId) {
        const page = await this.getPlaylistItemsPage(classified.playlistId, {
          ...queryOpts,
          pageToken: input.pageToken,
        });
        return {
          detectedKind: 'playlist',
          playlist: page.playlist,
          items: page.items,
          nextPageToken: page.nextPageToken,
        };
      }

      const video = await this.getVideoInfo(classified.videoId, queryOpts);
      return {
        detectedKind: 'video',
        hasPlaylist: Boolean(classified.playlistId),
        ...(classified.playlistId ? { playlistId: classified.playlistId } : {}),
        video,
      };
    }

    if (classified.kind === 'playlist') {
      const page = await this.getPlaylistItemsPage(classified.playlistId, {
        ...queryOpts,
        pageToken: input.pageToken,
      });
      return {
        detectedKind: 'playlist',
        playlist: page.playlist,
        items: page.items,
        nextPageToken: page.nextPageToken,
      };
    }

    const channelInput =
      classified.identifierType === 'id'
        ? classified.identifier
        : classified.identifierType === 'handle'
          ? classified.identifier
          : classified.identifierType === 'user'
            ? `https://www.youtube.com/user/${classified.identifier}`
            : `https://www.youtube.com/c/${classified.identifier}`;

    const channel = await this.resolveChannel(channelInput, queryOpts);
    if (!channel.uploadsPlaylistId) {
      throw new NotFoundError('This channel does not expose an uploads playlist.');
    }

    const page = await this.getPlaylistItemsPage(channel.uploadsPlaylistId, {
      ...queryOpts,
      pageToken: input.pageToken,
    });

    return {
      detectedKind: 'channel',
      channel,
      items: page.items,
      nextPageToken: page.nextPageToken,
    };
  },
};
