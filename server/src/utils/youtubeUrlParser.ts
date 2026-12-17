import { ValidationError } from './errors.js';

export type ParsedChannelInput =
  | { type: 'id'; value: string }
  | { type: 'handle'; value: string }
  | { type: 'username'; value: string }
  | { type: 'custom'; value: string };

export type ClassifiedYouTubeUrl =
  | {
      kind: 'video';
      videoId: string;
      isShort?: boolean;
      playlistId?: string;
    }
  | {
      kind: 'playlist';
      playlistId: string;
    }
  | {
      kind: 'channel';
      identifier: string;
      identifierType: 'id' | 'handle' | 'custom' | 'user';
    };

const MAX_INPUT_LENGTH = 2048;

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);

const VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID_REGEX = /^UC[A-Za-z0-9_-]{22}$/;
const HANDLE_REGEX = /^@[A-Za-z0-9_.-]{1,100}$/;
const PLAYLIST_ID_REGEX = /^[A-Za-z0-9_-]{2,120}$/;
const RAW_PLAYLIST_REGEX = /^(PL|UU|LL|FL|OLAK5uy_)[A-Za-z0-9_-]{1,100}$/;
const SLUG_REGEX = /^[A-Za-z0-9_.-]{1,100}$/;

function isRealPlaylistId(listId: string | null): listId is string {
  if (!listId || !PLAYLIST_ID_REGEX.test(listId)) {
    return false;
  }
  // Ignore auto-generated Mix/Radio playlists (RD...)
  if (listId.toUpperCase().startsWith('RD')) {
    return false;
  }
  return true;
}

function parseYouTubeUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(
      raw.startsWith('http://') || raw.startsWith('https://')
        ? raw
        : `https://${raw}`
    );
  } catch {
    throw new ValidationError('Invalid YouTube URL format.');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ValidationError('Only HTTP/HTTPS YouTube URLs are supported.');
  }

  const host = url.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
    throw new ValidationError(
      `Unsupported hostname "${host}". Expected a youtube.com or youtu.be URL.`
    );
  }

  return url;
}

/**
 * Classifies any supported YouTube URL, handle, or raw ID into a strict discriminated union.
 */
export function classifyYouTubeUrl(rawInput: string): ClassifiedYouTubeUrl {
  const input = rawInput.trim();
  if (!input || input.length > MAX_INPUT_LENGTH) {
    throw new ValidationError('Please provide a valid YouTube URL, handle, or ID.');
  }

  // Raw identifiers
  if (CHANNEL_ID_REGEX.test(input)) {
    return { kind: 'channel', identifier: input, identifierType: 'id' };
  }
  if (HANDLE_REGEX.test(input)) {
    return { kind: 'channel', identifier: input, identifierType: 'handle' };
  }
  if (RAW_PLAYLIST_REGEX.test(input)) {
    return { kind: 'playlist', playlistId: input };
  }
  if (VIDEO_ID_REGEX.test(input)) {
    return { kind: 'video', videoId: input };
  }

  // Reject explicit non-HTTP(S) schemes like javascript: or file: before normalizing
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(input) && !/^https?:\/\//i.test(input)) {
    throw new ValidationError('Only HTTP/HTTPS YouTube URLs are supported.');
  }

  const normalized =
    input.startsWith('http://') ||
    input.startsWith('https://') ||
    input.includes('youtube.com') ||
    input.includes('youtu.be')
      ? input
      : `https://www.youtube.com/${input.replace(/^\/+/, '')}`;

  const url = parseYouTubeUrl(normalized);
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split('/').filter(Boolean);
  const rawList = url.searchParams.get('list');
  const realPlaylistId = isRealPlaylistId(rawList) ? rawList : undefined;

  // youtu.be/<videoId>
  if (host === 'youtu.be') {
    const id = segments[0];
    if (id && VIDEO_ID_REGEX.test(id)) {
      return {
        kind: 'video',
        videoId: id,
        ...(realPlaylistId ? { playlistId: realPlaylistId } : {}),
      };
    }
    throw new ValidationError('Could not extract a valid YouTube video ID from youtu.be URL.');
  }

  // /watch?v=<videoId>(&list=...)
  const vParam = url.searchParams.get('v');
  if (vParam && VIDEO_ID_REGEX.test(vParam)) {
    return {
      kind: 'video',
      videoId: vParam,
      ...(realPlaylistId ? { playlistId: realPlaylistId } : {}),
    };
  }

  // /shorts/<id>, /live/<id>, /embed/<id>, /v/<id>
  if (segments.length >= 2 && ['shorts', 'live', 'embed', 'v'].includes(segments[0])) {
    const id = segments[1];
    if (VIDEO_ID_REGEX.test(id)) {
      return {
        kind: 'video',
        videoId: id,
        ...(segments[0] === 'shorts' ? { isShort: true } : {}),
        ...(realPlaylistId ? { playlistId: realPlaylistId } : {}),
      };
    }
  }

  // /playlist?list=<playlistId>
  if (segments[0] === 'playlist' && realPlaylistId) {
    return { kind: 'playlist', playlistId: realPlaylistId };
  }
  if (segments.length === 0 && realPlaylistId) {
    return { kind: 'playlist', playlistId: realPlaylistId };
  }

  // Channel formats: /@handle[/videos|shorts|streams|playlists], /channel/UC..., /user/..., /c/...
  if (segments.length > 0) {
    if (HANDLE_REGEX.test(segments[0])) {
      return {
        kind: 'channel',
        identifier: segments[0],
        identifierType: 'handle',
      };
    }
    if (segments[0] === 'channel' && segments[1] && CHANNEL_ID_REGEX.test(segments[1])) {
      return {
        kind: 'channel',
        identifier: segments[1],
        identifierType: 'id',
      };
    }
    if (segments[0] === 'user' && segments[1] && SLUG_REGEX.test(segments[1])) {
      return {
        kind: 'channel',
        identifier: segments[1],
        identifierType: 'user',
      };
    }
    if (segments[0] === 'c' && segments[1] && SLUG_REGEX.test(segments[1])) {
      return {
        kind: 'channel',
        identifier: segments[1],
        identifierType: 'custom',
      };
    }
    if (
      segments.length === 1 &&
      SLUG_REGEX.test(segments[0]) &&
      !['watch', 'playlist', 'shorts', 'live', 'embed'].includes(segments[0])
    ) {
      return {
        kind: 'channel',
        identifier: segments[0],
        identifierType: 'custom',
      };
    }
  }

  throw new ValidationError('Could not classify the provided YouTube URL or identifier.');
}

/**
 * Extracts a YouTube channel identifier (ID, @handle, username, or custom URL slug)
 * from either a raw channel ID/handle or a full YouTube channel URL.
 */
export function parseChannelInput(rawInput: string): ParsedChannelInput {
  const input = rawInput.trim();
  if (!input || input.length > MAX_INPUT_LENGTH) {
    throw new ValidationError('Please provide a valid YouTube channel ID or URL.');
  }

  if (CHANNEL_ID_REGEX.test(input)) {
    return { type: 'id', value: input };
  }

  if (HANDLE_REGEX.test(input)) {
    return { type: 'handle', value: input };
  }

  const normalized =
    input.startsWith('http://') || input.startsWith('https://') || input.includes('youtube.com')
      ? input
      : `https://www.youtube.com/${input.replace(/^\/+/, '')}`;

  const url = parseYouTubeUrl(normalized);
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.length === 0) {
    throw new ValidationError('Could not find a channel identifier in the provided URL.');
  }

  if (segments[0].startsWith('@') && HANDLE_REGEX.test(segments[0])) {
    return { type: 'handle', value: segments[0] };
  }

  if (segments[0] === 'channel' && segments[1] && CHANNEL_ID_REGEX.test(segments[1])) {
    return { type: 'id', value: segments[1] };
  }

  if (segments[0] === 'user' && segments[1] && SLUG_REGEX.test(segments[1])) {
    return { type: 'username', value: segments[1] };
  }

  if (segments[0] === 'c' && segments[1] && SLUG_REGEX.test(segments[1])) {
    return { type: 'custom', value: segments[1] };
  }

  if (SLUG_REGEX.test(segments[0])) {
    return { type: 'custom', value: segments[0] };
  }

  throw new ValidationError('Could not extract a valid YouTube channel identifier.');
}

/**
 * Extracts a YouTube playlist ID from a URL or raw playlist ID string.
 */
export function parsePlaylistId(rawInput: string): string {
  const input = rawInput.trim();
  if (!input || input.length > MAX_INPUT_LENGTH) {
    throw new ValidationError('Please provide a valid YouTube playlist URL or ID.');
  }

  if (RAW_PLAYLIST_REGEX.test(input)) {
    return input;
  }

  const url = parseYouTubeUrl(input);
  const listParam = url.searchParams.get('list');
  if (listParam && PLAYLIST_ID_REGEX.test(listParam)) {
    return listParam;
  }

  throw new ValidationError('Could not extract a valid YouTube playlist ID.');
}

/**
 * Extracts a canonical 11-character YouTube video ID from a URL or raw ID.
 */
export function parseVideoId(rawInput: string): string {
  const input = rawInput.trim();
  if (!input || input.length > MAX_INPUT_LENGTH) {
    throw new ValidationError('Please provide a valid YouTube video URL or ID.');
  }

  if (VIDEO_ID_REGEX.test(input)) {
    return input;
  }

  const url = parseYouTubeUrl(input);
  if (url.hostname.toLowerCase() === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    if (id && VIDEO_ID_REGEX.test(id)) return id;
  }

  const vParam = url.searchParams.get('v');
  if (vParam && VIDEO_ID_REGEX.test(vParam)) {
    return vParam;
  }

  const segments = url.pathname.split('/').filter(Boolean);
  const embedOrShortsIdx = segments.findIndex((s) =>
    ['shorts', 'embed', 'live', 'v'].includes(s)
  );
  if (embedOrShortsIdx !== -1 && segments[embedOrShortsIdx + 1]) {
    const id = segments[embedOrShortsIdx + 1];
    if (VIDEO_ID_REGEX.test(id)) return id;
  }

  throw new ValidationError('Could not extract a valid YouTube video ID.');
}
