import { ValidationError } from './errors.js';

export type ParsedChannelInput =
  | { type: 'id'; value: string }
  | { type: 'handle'; value: string }
  | { type: 'username'; value: string }
  | { type: 'custom'; value: string };

/**
 * Extracts a YouTube channel identifier (ID, @handle, username, or custom URL slug)
 * from either a raw channel ID/handle or a full YouTube channel URL.
 */
export function parseChannelInput(rawInput: string): ParsedChannelInput {
  const input = rawInput.trim();
  if (!input) {
    throw new ValidationError('Please provide a YouTube channel ID or URL.');
  }

  // Raw channel ID (always starts with UC and is 24 chars)
  if (/^UC[\w-]{22}$/.test(input)) {
    return { type: 'id', value: input };
  }

  // Raw handle (@username)
  if (/^@[\w.-]+$/.test(input)) {
    return { type: 'handle', value: input };
  }

  let url: URL;
  try {
    url = new URL(input.startsWith('http') ? input : `https://www.youtube.com/${input.replace(/^\/+/, '')}`);
  } catch {
    throw new ValidationError('Invalid YouTube channel URL or ID format.');
  }

  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.length === 0) {
    throw new ValidationError('Could not find a channel identifier in the provided URL.');
  }

  if (segments[0].startsWith('@')) {
    return { type: 'handle', value: segments[0] };
  }

  if (segments[0] === 'channel' && segments[1]) {
    return { type: 'id', value: segments[1] };
  }

  if (segments[0] === 'user' && segments[1]) {
    return { type: 'username', value: segments[1] };
  }

  if (segments[0] === 'c' && segments[1]) {
    return { type: 'custom', value: segments[1] };
  }

  return { type: 'custom', value: segments[0] };
}

/**
 * Extracts a YouTube playlist ID from a URL or raw playlist ID string.
 */
export function parsePlaylistId(rawInput: string): string {
  const input = rawInput.trim();
  if (!input) {
    throw new ValidationError('Please provide a YouTube playlist URL or ID.');
  }

  if (/^(PL|UU|LL|FL|OLAK5uy_)[\w-]+$/.test(input)) {
    return input;
  }

  try {
    const url = new URL(input.startsWith('http') ? input : `https://${input}`);
    const listParam = url.searchParams.get('list');
    if (listParam) {
      return listParam;
    }
  } catch {
    // Fall through to validation error
  }

  throw new ValidationError('Could not extract a valid YouTube playlist ID.');
}

/**
 * Extracts a canonical 11-character YouTube video ID from a URL or raw ID.
 */
export function parseVideoId(rawInput: string): string {
  const input = rawInput.trim();
  if (!input) {
    throw new ValidationError('Please provide a YouTube video URL or ID.');
  }

  if (/^[\w-]{11}$/.test(input)) {
    return input;
  }

  try {
    const url = new URL(input.startsWith('http') ? input : `https://${input}`);
    if (url.hostname.includes('youtu.be')) {
      const id = url.pathname.split('/').filter(Boolean)[0];
      if (id && /^[\w-]{11}$/.test(id)) return id;
    }

    const vParam = url.searchParams.get('v');
    if (vParam && /^[\w-]{11}$/.test(vParam)) {
      return vParam;
    }

    const segments = url.pathname.split('/').filter(Boolean);
    const embedOrShortsIdx = segments.findIndex((s) =>
      ['shorts', 'embed', 'live', 'v'].includes(s)
    );
    if (embedOrShortsIdx !== -1 && segments[embedOrShortsIdx + 1]) {
      const id = segments[embedOrShortsIdx + 1];
      if (/^[\w-]{11}$/.test(id)) return id;
    }
  } catch {
    // Fall through
  }

  throw new ValidationError('Could not extract a valid YouTube video ID.');
}
