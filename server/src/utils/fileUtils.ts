import fs from 'fs';
import path from 'path';

/**
 * Ensures a directory exists on disk, creating it recursively if needed.
 */
export function ensureDirSync(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * Sanitizes a video or playlist title for safe cross-platform filesystem usage.
 */
export function sanitizeFilename(name: string, maxLength = 120): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const fallback = cleaned.length > 0 ? cleaned : 'youtube-video';
  return fallback.slice(0, maxLength).trim();
}

/**
 * Formats ISO 8601 YouTube duration (e.g., PT1H2M10S) to human-readable string (1:02:10).
 */
export function formatIsoDuration(iso: string): { seconds: number; label: string } {
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return { seconds: 0, label: '0:00' };

  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  const totalSeconds = hours * 3600 + minutes * 60 + seconds;

  const pad = (n: number) => String(n).padStart(2, '0');
  const label =
    hours > 0
      ? `${hours}:${pad(minutes)}:${pad(seconds)}`
      : `${minutes}:${pad(seconds)}`;

  return { seconds: totalSeconds, label };
}

/**
 * Formats raw seconds into a human-readable duration label.
 */
export function formatSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${minutes}:${pad(seconds)}`;
}

/**
 * Builds a unique file path inside a target directory to avoid overwriting.
 */
export function getUniqueFilePath(dir: string, baseName: string, ext: string): string {
  ensureDirSync(dir);
  let candidate = path.join(dir, `${baseName}.${ext}`);
  let counter = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${baseName} (${counter}).${ext}`);
    counter += 1;
  }
  return candidate;
}
