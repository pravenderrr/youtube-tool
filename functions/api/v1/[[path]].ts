/**
 * Cloudflare Pages Function handling all `/api/v1/*` routes on the edge.
 * Uses pure Web Standard APIs (fetch, crypto.subtle, URL, ReadableStream).
 */

interface Env {
  YOUTUBE_API_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_DRIVE_FOLDER_NAME?: string;
  APP_ADMIN_EMAIL?: string;
  APP_ADMIN_PASSWORD?: string;
  AUTH_SECRET?: string;
}

interface EventContext {
  request: Request;
  env: Env;
  params: { path?: string | string[] };
}

interface EdgeJob {
  id: string;
  videoId: string;
  videoUrl: string;
  title: string;
  thumbnailUrl: string;
  resolution: string;
  destination: 'local' | 'google_drive';
  status: string;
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

interface DriveSession {
  accessToken: string;
  refreshToken?: string;
  userEmail?: string;
  userName?: string;
  folderId?: string;
}

const edgeJobs = new Map<string, EdgeJob>();

function parseCookies(request: Request): Record<string, string> {
  const header = request.headers.get('cookie') || '';
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      result[k] = decodeURIComponent(v);
    }
  }
  return result;
}

function makeCookie(name: string, value: string, maxAgeSec = 60 * 60 * 24 * 7): string {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=${maxAgeSec}`;
}

function getDriveConfigFromRequest(request: Request, env: Env): { clientId: string; clientSecret: string } {
  const cookies = parseCookies(request);
  if (cookies.yt_drive_cfg) {
    try {
      const parsed = JSON.parse(fromBase64Url(cookies.yt_drive_cfg)) as {
        clientId?: string;
        clientSecret?: string;
      };
      if (parsed.clientId && parsed.clientSecret) {
        return { clientId: parsed.clientId, clientSecret: parsed.clientSecret };
      }
    } catch {
      // Ignore malformed cookie
    }
  }
  return {
    clientId: (env.GOOGLE_CLIENT_ID || '').trim(),
    clientSecret: (env.GOOGLE_CLIENT_SECRET || '').trim(),
  };
}

function getDriveFolderFromRequest(request: Request, env: Env): string {
  const cookies = parseCookies(request);
  if (cookies.yt_drive_folder && cookies.yt_drive_folder.trim()) {
    return cookies.yt_drive_folder.trim();
  }
  return env.GOOGLE_DRIVE_FOLDER_NAME || 'YouTube Tool Downloads';
}

function getDriveSessionFromRequest(request: Request): DriveSession | null {
  const cookies = parseCookies(request);
  if (!cookies.yt_drive_sess) return null;
  try {
    return JSON.parse(fromBase64Url(cookies.yt_drive_sess)) as DriveSession;
  } catch {
    return null;
  }
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ success: true, data }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function errorJson(message: string, status = 400, code = 'API_ERROR'): Response {
  return new Response(
    JSON.stringify({ success: false, error: { code, message } }),
    { status, headers: { 'Content-Type': 'application/json' } }
  );
}

async function hmacSign(payload: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function toBase64Url(str: string): string {
  return btoa(unescape(encodeURIComponent(str)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function fromBase64Url(b64: string): string {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/');
  return decodeURIComponent(escape(atob(padded)));
}

function getSecret(env: Env): string {
  return (
    env.AUTH_SECRET ||
    `${env.APP_ADMIN_EMAIL || 'pintusingh123493@gmail.com'}:${env.APP_ADMIN_PASSWORD || 'Pintu@1106'}:yt-tool-secret`
  );
}

async function verifyRequestAuth(request: Request, env: Env): Promise<{ email: string; name: string } | null> {
  const url = new URL(request.url);
  const authHeader = request.headers.get('authorization') || '';
  let token = '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    token = url.searchParams.get('token') || '';
  }
  if (!token) return null;

  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payloadB64, sig] = parts;
  const expected = await hmacSign(payloadB64, getSecret(env));
  if (sig !== expected) return null;

  try {
    const decoded = JSON.parse(fromBase64Url(payloadB64)) as {
      email: string;
      name: string;
      exp: number;
    };
    if (!decoded.exp || decoded.exp < Date.now()) return null;
    return { email: decoded.email, name: decoded.name };
  } catch {
    return null;
  }
}

function parseChannelInput(raw: string): { type: 'id' | 'handle' | 'username' | 'custom'; value: string } {
  const input = raw.trim();
  if (/^UC[\w-]{22}$/.test(input)) return { type: 'id', value: input };
  if (/^@[\w.-]+$/.test(input)) return { type: 'handle', value: input };
  const url = new URL(input.startsWith('http') ? input : `https://www.youtube.com/${input.replace(/^\/+/, '')}`);
  const segs = url.pathname.split('/').filter(Boolean);
  if (segs[0]?.startsWith('@')) return { type: 'handle', value: segs[0] };
  if (segs[0] === 'channel' && segs[1]) return { type: 'id', value: segs[1] };
  if (segs[0] === 'user' && segs[1]) return { type: 'username', value: segs[1] };
  if (segs[0] === 'c' && segs[1]) return { type: 'custom', value: segs[1] };
  return { type: 'custom', value: segs[0] || input };
}

function parsePlaylistId(raw: string): string {
  const input = raw.trim();
  if (/^(PL|UU|LL|FL|OLAK5uy_)[\w-]+$/.test(input)) return input;
  const url = new URL(input.startsWith('http') ? input : `https://${input}`);
  const list = url.searchParams.get('list');
  if (list) return list;
  throw new Error('Could not extract a valid YouTube playlist ID.');
}

function parseVideoId(raw: string): string {
  const input = raw.trim();
  if (/^[\w-]{11}$/.test(input)) return input;
  const url = new URL(input.startsWith('http') ? input : `https://${input}`);
  if (url.hostname.includes('youtu.be')) {
    const id = url.pathname.split('/').filter(Boolean)[0];
    if (id && /^[\w-]{11}$/.test(id)) return id;
  }
  const v = url.searchParams.get('v');
  if (v && /^[\w-]{11}$/.test(v)) return v;
  const segs = url.pathname.split('/').filter(Boolean);
  const idx = segs.findIndex((s) => ['shorts', 'embed', 'live', 'v'].includes(s));
  if (idx !== -1 && segs[idx + 1]) return segs[idx + 1];
  throw new Error('Could not extract a valid YouTube video ID.');
}

function formatIsoDuration(iso: string): { seconds: number; label: string } {
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return { seconds: 0, label: '0:00' };
  const h = Number(m[1] ?? 0);
  const min = Number(m[2] ?? 0);
  const s = Number(m[3] ?? 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    seconds: h * 3600 + min * 60 + s,
    label: h > 0 ? `${h}:${pad(min)}:${pad(s)}` : `${min}:${pad(s)}`,
  };
}

function formatSeconds(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
}

async function ytApiFetch(endpoint: string, params: Record<string, string>, apiKey: string) {
  const u = new URL(`https://www.googleapis.com/youtube/v3/${endpoint}`);
  for (const [k, v] of Object.entries(params)) {
    if (v) u.searchParams.set(k, v);
  }
  u.searchParams.set('key', apiKey);
  const res = await fetch(u.toString());
  const data = (await res.json()) as { error?: { message?: string }; items?: any[]; nextPageToken?: string };
  if (!res.ok) {
    throw new Error(data.error?.message || `YouTube API HTTP ${res.status}`);
  }
  return data;
}

async function resolveChannel(input: string, apiKey: string) {
  const parsed = parseChannelInput(input);
  let res: { items?: any[] } = {};
  if (parsed.type === 'id') {
    res = await ytApiFetch('channels', { part: 'snippet,statistics,contentDetails', id: parsed.value }, apiKey);
  } else if (parsed.type === 'handle') {
    res = await ytApiFetch('channels', { part: 'snippet,statistics,contentDetails', forHandle: parsed.value }, apiKey);
  } else if (parsed.type === 'username') {
    res = await ytApiFetch('channels', { part: 'snippet,statistics,contentDetails', forUsername: parsed.value }, apiKey);
  }

  let item = res.items?.[0];
  if (!item) {
    const search = await ytApiFetch('search', { part: 'snippet', q: parsed.value, type: 'channel', maxResults: '1' }, apiKey);
    const chId = search.items?.[0]?.snippet?.channelId;
    if (chId) {
      const detail = await ytApiFetch('channels', { part: 'snippet,statistics,contentDetails', id: chId }, apiKey);
      item = detail.items?.[0];
    }
  }
  if (!item) throw new Error(`No YouTube channel found for "${input}".`);

  const thumbs = item.snippet?.thumbnails;
  return {
    id: item.id,
    title: item.snippet?.title ?? 'Untitled Channel',
    description: item.snippet?.description ?? '',
    customUrl: item.snippet?.customUrl,
    thumbnailUrl: thumbs?.high?.url || thumbs?.medium?.url || thumbs?.default?.url || '',
    subscriberCount: item.statistics?.subscriberCount,
    videoCount: item.statistics?.videoCount,
    uploadsPlaylistId: item.contentDetails?.relatedPlaylists?.uploads,
  };
}

const IOS_UA = 'com.google.ios.youtube/20.11.6 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X;)';
const ANDROID_UA = 'com.google.android.youtube/20.11.6 (Linux; U; Android 14) gzip';

async function fetchInnertubePlayer(videoId: string) {
  const clients = [
    {
      ua: IOS_UA,
      clientIdHeader: '5',
      clientVersion: '20.11.6',
      clientContext: {
        clientName: 'IOS',
        clientVersion: '20.11.6',
        deviceMake: 'Apple',
        deviceModel: 'iPhone16,2',
        osName: 'iPhone',
        osVersion: '17.5.1',
        hl: 'en',
        gl: 'US',
      },
    },
    {
      ua: ANDROID_UA,
      clientIdHeader: '3',
      clientVersion: '20.11.6',
      clientContext: {
        clientName: 'ANDROID',
        clientVersion: '20.11.6',
        androidSdkVersion: 34,
        hl: 'en',
        gl: 'US',
      },
    },
  ];

  let lastReason = '';
  let lastStatus = 400;
  for (const c of clients) {
    const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false&alt=json', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': c.ua,
        'X-YouTube-Client-Name': c.clientIdHeader,
        'X-YouTube-Client-Version': c.clientVersion,
      },
      body: JSON.stringify({
        videoId,
        racyCheckOk: true,
        contentCheckOk: true,
        context: { client: c.clientContext },
      }),
    });
    lastStatus = res.status;
    if (!res.ok) continue;
    const data = (await res.json()) as any;
    const formats = data?.streamingData?.formats ?? [];
    const adaptive = data?.streamingData?.adaptiveFormats ?? [];
    if ([...formats, ...adaptive].some((f: any) => Boolean(f.url))) {
      return { info: data, userAgent: c.ua };
    }
    if (data?.playabilityStatus?.reason) {
      lastReason = data.playabilityStatus.reason;
    }
  }
  throw new Error(
    lastReason
      ? `YouTube blocked Cloudflare edge download: ${lastReason}. Use the local YouTube Tool app on your PC for downloading.`
      : `YouTube player returned HTTP ${lastStatus} with no playable streams for "${videoId}".`
  );
}

function selectInnertubeFormat(info: any, resolution: string) {
  const formats: any[] = info?.streamingData?.formats || [];
  const adaptive: any[] = info?.streamingData?.adaptiveFormats || [];
  const all = [...formats, ...adaptive].filter((f) => Boolean(f.url));

  const hasVideo = (f: any) => f.mimeType?.startsWith('video/') || Boolean(f.width);
  const hasAudio = (f: any) => f.mimeType?.startsWith('audio/') || Boolean(f.audioChannels);

  if (resolution === 'audio_only') {
    const audio = all
      .filter((f) => hasAudio(f) && !hasVideo(f))
      .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0] ||
      all.find((f) => hasAudio(f));
    if (!audio) throw new Error('No audio stream found.');
    const ext = audio.mimeType?.includes('webm') ? 'webm' : 'm4a';
    return { format: audio, ext, mimeType: ext === 'webm' ? 'audio/webm' : 'audio/mp4' };
  }

  const combined = formats
    .filter((f) => Boolean(f.url) && f.height)
    .sort((a, b) => (b.height || 0) - (a.height || 0));

  const videoOnly = all
    .filter((f) => hasVideo(f) && f.height)
    .sort((a, b) => (b.height || 0) - (a.height || 0));

  if (resolution === 'highest') {
    const best = combined[0] || videoOnly[0];
    if (best) return { format: best, ext: 'mp4', mimeType: 'video/mp4' };
  }

  const targetH = Number.parseInt(resolution.replace('p', ''), 10);
  const pool = combined.length > 0 ? combined : videoOnly;
  const chosen =
    pool.find((f) => f.height === targetH) ||
    pool.find((f) => (f.height || 0) <= targetH) ||
    pool[0] ||
    all[0];

  if (!chosen) throw new Error('No downloadable video stream found.');
  return { format: chosen, ext: 'mp4', mimeType: 'video/mp4' };
}

export async function onRequest(context: EventContext): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);
  const rawPath = Array.isArray(context.params.path)
    ? context.params.path.join('/')
    : context.params.path || '';
  const route = `/${rawPath}`;
  const method = request.method.toUpperCase();

  try {
    // Public routes
    if (route === '/health' && method === 'GET') {
      const driveCfg = getDriveConfigFromRequest(request, env);
      return json({
        status: 'ok',
        environment: 'cloudflare-pages',
        youtubeApiConfigured: Boolean(env.YOUTUBE_API_KEY),
        googleDriveConfigured: Boolean(driveCfg.clientId && driveCfg.clientSecret),
        downloadDir: 'Browser / Google Drive',
      });
    }

    if (route === '/auth/login' && method === 'POST') {
      const body = (await request.json()) as { email?: string; password?: string };
      const expectedEmail = (env.APP_ADMIN_EMAIL || 'pintusingh123493@gmail.com').toLowerCase();
      const expectedPass = env.APP_ADMIN_PASSWORD || 'Pintu@1106';

      if (
        (body.email || '').trim().toLowerCase() !== expectedEmail ||
        body.password !== expectedPass
      ) {
        return errorJson('Invalid email or password.', 401, 'UNAUTHORIZED');
      }

      const payloadB64 = toBase64Url(
        JSON.stringify({
          email: expectedEmail,
          name: 'Pintu Singh',
          exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
        })
      );
      const sig = await hmacSign(payloadB64, getSecret(env));
      return json({
        token: `${payloadB64}.${sig}`,
        user: { email: expectedEmail, name: 'Pintu Singh' },
      });
    }

    if (route === '/drive/callback' && method === 'GET') {
      const code = url.searchParams.get('code') || '';
      const err = url.searchParams.get('error') || '';
      if (err) {
        return Response.redirect(`${url.origin}/?drive_error=${encodeURIComponent(err)}`, 302);
      }
      const { clientId, clientSecret } = getDriveConfigFromRequest(request, env);
      const redirectUri = `${url.origin}/api/v1/drive/callback`;

      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
      });
      const tokenData = (await tokenRes.json()) as { access_token?: string; refresh_token?: string };
      if (!tokenData.access_token) {
        return Response.redirect(`${url.origin}/?drive_error=Failed+to+obtain+Drive+token`, 302);
      }

      const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const userData = (await userRes.json()) as { email?: string; name?: string };

      const newSession: DriveSession = {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        userEmail: userData.email,
        userName: userData.name,
      };
      const sessCookie = makeCookie('yt_drive_sess', toBase64Url(JSON.stringify(newSession)));
      const html = `<!doctype html><html><body><script>
        if (window.opener) {
          window.opener.postMessage({ type: 'drive_connected', success: true }, window.location.origin);
          window.close();
        } else {
          window.location.replace('/?drive_connected=true');
        }
      </script><p>Google Drive connected. You can close this window.</p></body></html>`;
      return new Response(html, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Set-Cookie': sessCookie,
        },
      });
    }

    // Auth guard for all remaining routes
    const user = await verifyRequestAuth(request, env);
    if (!user) {
      return errorJson('Please sign in to access YouTube Tool.', 401, 'UNAUTHORIZED');
    }

    if (route === '/auth/me' && method === 'GET') {
      return json({ user });
    }

    const ytKey = (request.headers.get('x-youtube-api-key') || env.YOUTUBE_API_KEY || '').trim();

    // YouTube Data API routes
    if (route === '/youtube/channel/playlists' && method === 'GET') {
      if (!ytKey) return errorJson('YouTube Data API key is not configured. Set it in Settings.', 400, 'VALIDATION_ERROR');
      const chInput = url.searchParams.get('channel') || '';
      const channel = await resolveChannel(chInput, ytKey);
      const playlists: any[] = [];
      let pageToken = '';
      do {
        const res = await ytApiFetch('playlists', {
          part: 'snippet,contentDetails',
          channelId: channel.id,
          maxResults: '50',
          pageToken,
        }, ytKey);
        for (const item of res.items ?? []) {
          const thumbs = item.snippet?.thumbnails;
          playlists.push({
            id: item.id,
            title: item.snippet?.title ?? 'Untitled Playlist',
            description: item.snippet?.description ?? '',
            thumbnailUrl: thumbs?.high?.url || thumbs?.medium?.url || thumbs?.default?.url || '',
            itemCount: item.contentDetails?.itemCount ?? 0,
            publishedAt: item.snippet?.publishedAt ?? '',
            channelId: channel.id,
            channelTitle: channel.title,
            url: `https://www.youtube.com/playlist?list=${item.id}`,
          });
        }
        pageToken = res.nextPageToken || '';
      } while (pageToken && playlists.length < 250);
      return json({ channel, playlists });
    }

    if ((route === '/youtube/playlist/videos' || route === '/youtube/channel/videos') && method === 'GET') {
      if (!ytKey) return errorJson('YouTube Data API key is not configured. Set it in Settings.', 400, 'VALIDATION_ERROR');
      let playlistId = '';
      let playlistTitle = '';
      let channelTitle = '';
      let channelObj: any = null;

      if (route === '/youtube/channel/videos') {
        const ch = await resolveChannel(url.searchParams.get('channel') || '', ytKey);
        channelObj = ch;
        playlistId = ch.uploadsPlaylistId;
        playlistTitle = ch.title;
        channelTitle = ch.title;
      } else {
        playlistId = parsePlaylistId(url.searchParams.get('playlist') || '');
        const meta = await ytApiFetch('playlists', { part: 'snippet', id: playlistId }, ytKey);
        playlistTitle = meta.items?.[0]?.snippet?.title ?? `Playlist ${playlistId}`;
        channelTitle = meta.items?.[0]?.snippet?.channelTitle ?? 'YouTube';
      }

      const limit = Math.min(200, Number(url.searchParams.get('limit') || 100));
      const rawItems: any[] = [];
      let pageToken = '';
      do {
        const res = await ytApiFetch('playlistItems', {
          part: 'snippet,contentDetails',
          playlistId,
          maxResults: '50',
          pageToken,
        }, ytKey);
        for (const item of res.items ?? []) {
          const vid = item.contentDetails?.videoId ?? item.snippet?.resourceId?.videoId;
          const title = item.snippet?.title ?? '';
          if (!vid || title === 'Deleted video' || title === 'Private video') continue;
          const thumbs = item.snippet?.thumbnails;
          rawItems.push({
            id: vid,
            title,
            description: item.snippet?.description ?? '',
            thumbnailUrl: thumbs?.high?.url || thumbs?.medium?.url || thumbs?.default?.url || '',
            channelTitle: item.snippet?.videoOwnerChannelTitle || channelTitle,
            url: `https://www.youtube.com/watch?v=${vid}`,
          });
        }
        pageToken = res.nextPageToken || '';
      } while (pageToken && rawItems.length < limit);

      return json(
        channelObj
          ? { channel: channelObj, videos: rawItems }
          : { playlistId, playlistTitle, channelTitle, videos: rawItems }
      );
    }

    if (route === '/youtube/video/info' && method === 'GET') {
      const videoId = parseVideoId(url.searchParams.get('url') || '');
      try {
        const { info } = await fetchInnertubePlayer(videoId);
        const details = info.videoDetails || {};
        const durationSec = Number(details.lengthSeconds || 0);
        const thumbs = details.thumbnail?.thumbnails || [];
        return json({
          id: videoId,
          title: details.title || `YouTube Video (${videoId})`,
          description: details.shortDescription || '',
          thumbnailUrl: thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          durationSeconds: durationSec,
          durationLabel: formatSeconds(durationSec),
          channelTitle: details.author || 'YouTube Creator',
          url: `https://www.youtube.com/watch?v=${videoId}`,
          availableResolutions: [
            { resolution: 'highest', label: 'Best Available', formatLabel: 'Best Available (Auto)', hasAudio: true },
            { resolution: '1080p', label: '1080p', formatLabel: '1080p Full HD', hasAudio: true },
            { resolution: '720p', label: '720p', formatLabel: '720p HD', hasAudio: true },
            { resolution: '480p', label: '480p', formatLabel: '480p SD', hasAudio: true },
            { resolution: '360p', label: '360p', formatLabel: '360p Compact', hasAudio: true },
            { resolution: 'audio_only', label: 'Audio Only', formatLabel: 'Audio Only (M4A)', hasAudio: true },
          ],
        });
      } catch (innertubeErr) {
        if (!ytKey) throw innertubeErr;
        const ytRes = await ytApiFetch('videos', { part: 'snippet,contentDetails', id: videoId }, ytKey);
        const item = ytRes.items?.[0];
        if (!item) throw innertubeErr;
        const dur = formatIsoDuration(item.contentDetails?.duration || '');
        const thumbs = item.snippet?.thumbnails;
        return json({
          id: videoId,
          title: item.snippet?.title || `YouTube Video (${videoId})`,
          description: item.snippet?.description || '',
          thumbnailUrl: thumbs?.maxres?.url || thumbs?.high?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          durationSeconds: dur.seconds,
          durationLabel: dur.label,
          channelTitle: item.snippet?.channelTitle || 'YouTube Creator',
          url: `https://www.youtube.com/watch?v=${videoId}`,
          availableResolutions: [
            { resolution: 'highest', label: 'Best Available', formatLabel: 'Best Available (Auto)', hasAudio: true },
            { resolution: '1080p', label: '1080p', formatLabel: '1080p Full HD', hasAudio: true },
            { resolution: '720p', label: '720p', formatLabel: '720p HD', hasAudio: true },
            { resolution: '480p', label: '480p', formatLabel: '480p SD', hasAudio: true },
            { resolution: '360p', label: '360p', formatLabel: '360p Compact', hasAudio: true },
            { resolution: 'audio_only', label: 'Audio Only', formatLabel: 'Audio Only (M4A)', hasAudio: true },
          ],
        });
      }
    }

    // Downloads & Edge Streaming
    if (route === '/downloads/events' && method === 'GET') {
      const snapshot = Array.from(edgeJobs.values());
      return new Response(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`, {
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
        },
      });
    }

    if (route === '/downloads' && method === 'GET') {
      return json(Array.from(edgeJobs.values()));
    }

    if (route === '/downloads/video' && method === 'POST') {
      const body = (await request.json()) as {
        videoUrl: string;
        resolution?: string;
        destination?: 'local' | 'google_drive';
        title?: string;
        thumbnailUrl?: string;
      };
      const videoId = parseVideoId(body.videoUrl);
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const job: EdgeJob = {
        id,
        videoId,
        videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
        title: body.title || `YouTube Video (${videoId})`,
        thumbnailUrl: body.thumbnailUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        resolution: body.resolution || '720p',
        destination: body.destination || 'local',
        status: 'completed',
        progress: 100,
        downloadedBytes: 0,
        totalBytes: 0,
        fileName: `${(body.title || videoId).replace(/[<>:"/\\|?*]/g, '')}.mp4`,
        localFilePath: 'edge-stream',
        createdAt: now,
        updatedAt: now,
      };
      edgeJobs.set(id, job);
      return json(job, 201);
    }

    if ((route === '/downloads/playlist' || route === '/downloads/channel') && method === 'POST') {
      if (!ytKey) return errorJson('YouTube Data API key is not configured. Set it in Settings.', 400, 'VALIDATION_ERROR');
      const body = (await request.json()) as {
        playlistUrlOrId?: string;
        channelUrlOrId?: string;
        resolution?: string;
        destination?: 'local' | 'google_drive';
        videoIds?: string[];
        limit?: number;
      };

      let playlistId = '';
      let collectionTitle = '';
      if (route === '/downloads/channel') {
        const ch = await resolveChannel(body.channelUrlOrId || '', ytKey);
        playlistId = ch.uploadsPlaylistId;
        collectionTitle = ch.title;
      } else {
        playlistId = parsePlaylistId(body.playlistUrlOrId || '');
        const meta = await ytApiFetch('playlists', { part: 'snippet', id: playlistId }, ytKey);
        collectionTitle = meta.items?.[0]?.snippet?.title ?? `Playlist ${playlistId}`;
      }

      const maxItems = Math.min(100, body.limit || 100);
      const res = await ytApiFetch('playlistItems', {
        part: 'snippet,contentDetails',
        playlistId,
        maxResults: String(Math.min(50, maxItems)),
      }, ytKey);

      const created: EdgeJob[] = [];
      const now = new Date().toISOString();
      for (const item of res.items ?? []) {
        const vid = item.contentDetails?.videoId ?? item.snippet?.resourceId?.videoId;
        const title = item.snippet?.title ?? '';
        if (!vid || title === 'Deleted video' || title === 'Private video') continue;
        if (body.videoIds && body.videoIds.length > 0 && !body.videoIds.includes(vid)) continue;
        const thumbs = item.snippet?.thumbnails;
        const id = crypto.randomUUID();
        const job: EdgeJob = {
          id,
          videoId: vid,
          videoUrl: `https://www.youtube.com/watch?v=${vid}`,
          title,
          thumbnailUrl: thumbs?.high?.url || thumbs?.medium?.url || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          resolution: body.resolution || '720p',
          destination: body.destination || 'local',
          status: 'completed',
          progress: 100,
          downloadedBytes: 0,
          totalBytes: 0,
          fileName: `${title.replace(/[<>:"/\\|?*]/g, '')}.mp4`,
          localFilePath: 'edge-stream',
          playlistTitle: collectionTitle,
          createdAt: now,
          updatedAt: now,
        };
        edgeJobs.set(id, job);
        created.push(job);
      }

      return json(
        route === '/downloads/channel'
          ? { channelTitle: collectionTitle, queuedCount: created.length, jobs: created }
          : { playlistTitle: collectionTitle, queuedCount: created.length, jobs: created },
        201
      );
    }

    const fileMatch = route.match(/^\/downloads\/([^/]+)\/file$/);
    if (fileMatch && method === 'GET') {
      const job = edgeJobs.get(fileMatch[1]);
      if (!job) return errorJson('Download job not found.', 404, 'NOT_FOUND');

      const { info, userAgent } = await fetchInnertubePlayer(job.videoId);
      const { format, ext, mimeType } = selectInnertubeFormat(info, job.resolution);
      const streamRes = await fetch(format.url, {
        headers: {
          'User-Agent': userAgent,
        },
      });
      if (!streamRes.ok || !streamRes.body) {
        return errorJson(`Upstream stream returned HTTP ${streamRes.status}`, 502);
      }

      const safeName = (job.title || job.videoId).replace(/[<>:"/\\|?*]/g, '').trim() || job.videoId;
      return new Response(streamRes.body, {
        headers: {
          'Content-Type': mimeType,
          'Content-Disposition': `attachment; filename="${safeName}.${ext}"`,
        },
      });
    }

    if (route === '/downloads/finished' && method === 'DELETE') {
      edgeJobs.clear();
      return json({ removed: 1 });
    }

    // Google Drive routes
    if (route === '/drive/status' && method === 'GET') {
      const { clientId, clientSecret } = getDriveConfigFromRequest(request, env);
      const sess = getDriveSessionFromRequest(request);
      const folderName = getDriveFolderFromRequest(request, env);
      return json({
        configured: Boolean(clientId && clientSecret),
        connected: Boolean(sess?.accessToken),
        userEmail: sess?.userEmail,
        userName: sess?.userName,
        folderName,
        folderId: sess?.folderId,
      });
    }

    if (route === '/drive/folder' && method === 'POST') {
      const body = (await request.json()) as { folderName?: string };
      const folderName = (body.folderName || '').trim();
      if (!folderName) {
        return errorJson('Folder name cannot be empty.', 400, 'VALIDATION_ERROR');
      }
      const { clientId, clientSecret } = getDriveConfigFromRequest(request, env);
      const sess = getDriveSessionFromRequest(request);
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            configured: Boolean(clientId && clientSecret),
            connected: Boolean(sess?.accessToken),
            userEmail: sess?.userEmail,
            userName: sess?.userName,
            folderName,
          },
        }),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Set-Cookie': makeCookie('yt_drive_folder', folderName),
          },
        }
      );
    }

    if (route === '/drive/config' && method === 'POST') {
      const body = (await request.json()) as { clientId?: string; clientSecret?: string };
      const clientId = (body.clientId || '').trim();
      const clientSecret = (body.clientSecret || '').trim();
      if (!clientId.endsWith('.apps.googleusercontent.com')) {
        return errorJson(
          'Invalid Google OAuth Client ID. It must end with ".apps.googleusercontent.com" (from Google Cloud Console -> Credentials -> OAuth 2.0 Client IDs).',
          400,
          'VALIDATION_ERROR'
        );
      }
      if (!clientSecret) {
        return errorJson('Google OAuth Client Secret is required.', 400, 'VALIDATION_ERROR');
      }
      const cfgCookie = makeCookie('yt_drive_cfg', toBase64Url(JSON.stringify({ clientId, clientSecret })));
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            configured: true,
            connected: false,
            folderName: env.GOOGLE_DRIVE_FOLDER_NAME || 'YouTube Tool Downloads',
          },
        }),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Set-Cookie': cfgCookie,
          },
        }
      );
    }

    if (route === '/drive/auth-url' && method === 'GET') {
      const { clientId } = getDriveConfigFromRequest(request, env);
      if (!clientId || !clientId.endsWith('.apps.googleusercontent.com')) {
        return errorJson(
          'Google Drive OAuth Client ID is missing or invalid. Enter a valid OAuth 2.0 Client ID (*.apps.googleusercontent.com) in Settings.',
          400,
          'VALIDATION_ERROR'
        );
      }
      const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      authUrl.searchParams.set('client_id', clientId);
      authUrl.searchParams.set('redirect_uri', `${url.origin}/api/v1/drive/callback`);
      authUrl.searchParams.set('response_type', 'code');
      authUrl.searchParams.set('access_type', 'offline');
      authUrl.searchParams.set('prompt', 'consent');
      authUrl.searchParams.set(
        'scope',
        'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile'
      );
      return json({ url: authUrl.toString() });
    }

    if (route === '/drive/files' && method === 'GET') {
      const sess = getDriveSessionFromRequest(request);
      if (!sess?.accessToken) {
        return errorJson('Google Drive is not connected.', 401, 'UNAUTHORIZED');
      }
      const listRes = await fetch(
        'https://www.googleapis.com/drive/v3/files?fields=files(id,name,size,mimeType,createdTime,webViewLink)&orderBy=createdTime+desc&pageSize=50',
        { headers: { Authorization: `Bearer ${sess.accessToken}` } }
      );
      const data = (await listRes.json()) as { files?: any[] };
      return json(data.files ?? []);
    }

    if (route === '/drive/disconnect' && method === 'POST') {
      const { clientId, clientSecret } = getDriveConfigFromRequest(request, env);
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            configured: Boolean(clientId && clientSecret),
            connected: false,
            folderName: env.GOOGLE_DRIVE_FOLDER_NAME || 'YouTube Tool Downloads',
          },
        }),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Set-Cookie': makeCookie('yt_drive_sess', '', 0),
          },
        }
      );
    }

    return errorJson(`Route ${method} ${route} not found.`, 404, 'ROUTE_NOT_FOUND');
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected edge error.';
    return errorJson(message, 500, 'INTERNAL_ERROR');
  }
}
