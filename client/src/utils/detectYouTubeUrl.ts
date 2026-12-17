export type DetectedUrlBadge =
  | { label: 'Video'; tone: 'blue' }
  | { label: 'Short'; tone: 'orange' }
  | { label: 'Video in Playlist'; tone: 'blue' }
  | { label: 'Playlist'; tone: 'green' }
  | { label: 'Channel'; tone: 'neutral' };

const ALLOWED_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{22}$/;
const HANDLE_RE = /^@[A-Za-z0-9_.-]{1,100}$/;
const RAW_PLAYLIST_RE = /^(PL|UU|LL|FL|OLAK5uy_)[A-Za-z0-9_-]{1,100}$/;
const PLAYLIST_ID_RE = /^[A-Za-z0-9_-]{2,120}$/;

function isRealPlaylist(list: string | null): boolean {
  return Boolean(list && PLAYLIST_ID_RE.test(list) && !list.toUpperCase().startsWith('RD'));
}

/**
 * Lightweight client-side classifier for instant input-bar type badges.
 */
export function detectYouTubeUrl(raw: string): DetectedUrlBadge | null {
  const input = raw.trim();
  if (!input || input.length > 2048) return null;

  if (CHANNEL_ID_RE.test(input) || HANDLE_RE.test(input)) {
    return { label: 'Channel', tone: 'neutral' };
  }
  if (RAW_PLAYLIST_RE.test(input)) {
    return { label: 'Playlist', tone: 'green' };
  }
  if (VIDEO_ID_RE.test(input)) {
    return { label: 'Video', tone: 'blue' };
  }

  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(input) && !/^https?:\/\//i.test(input)) {
    return null;
  }

  let url: URL;
  try {
    const normalized =
      input.startsWith('http://') || input.startsWith('https://')
        ? input
        : `https://${input}`;
    url = new URL(normalized);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.has(host)) return null;

  const segments = url.pathname.split('/').filter(Boolean);
  const hasList = isRealPlaylist(url.searchParams.get('list'));

  if (host === 'youtu.be') {
    if (segments[0] && VIDEO_ID_RE.test(segments[0])) {
      return hasList
        ? { label: 'Video in Playlist', tone: 'blue' }
        : { label: 'Video', tone: 'blue' };
    }
    return null;
  }

  const v = url.searchParams.get('v');
  if (v && VIDEO_ID_RE.test(v)) {
    return hasList
      ? { label: 'Video in Playlist', tone: 'blue' }
      : { label: 'Video', tone: 'blue' };
  }

  if (segments[0] === 'shorts' && segments[1] && VIDEO_ID_RE.test(segments[1])) {
    return { label: 'Short', tone: 'orange' };
  }

  if (
    segments[1] &&
    ['live', 'embed', 'v'].includes(segments[0]) &&
    VIDEO_ID_RE.test(segments[1])
  ) {
    return { label: 'Video', tone: 'blue' };
  }

  if ((segments[0] === 'playlist' || segments.length === 0) && hasList) {
    return { label: 'Playlist', tone: 'green' };
  }

  if (segments.length > 0) {
    if (
      HANDLE_RE.test(segments[0]) ||
      (segments[0] === 'channel' && segments[1] && CHANNEL_ID_RE.test(segments[1])) ||
      (segments[0] === 'user' && segments[1]) ||
      (segments[0] === 'c' && segments[1])
    ) {
      return { label: 'Channel', tone: 'neutral' };
    }
  }

  return null;
}
