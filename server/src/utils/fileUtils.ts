import fs from 'fs';
import path from 'path';
import { ValidationError } from './errors.js';

const WINDOWS_RESERVED_NAMES = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
]);

/**
 * Verifies that `targetPath` resolves strictly inside `baseDir` (preventing path traversal).
 */
export function assertPathInsideDir(baseDir: string, targetPath: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  const relative = path.relative(resolvedBase, resolvedTarget);

  if (
    !relative ||
    relative === '.' ||
    relative.startsWith('..') ||
    path.isAbsolute(relative)
  ) {
    throw new ValidationError('Invalid file path: target escapes base directory.');
  }
  return resolvedTarget;
}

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
 * Rejects dot-only segments (., ..), Windows reserved names, and illegal characters.
 */
export function sanitizeFilename(name: string, maxLength = 120): string {
  let cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .trim();

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    cleaned = 'youtube-video';
  }

  const upper = cleaned.toUpperCase();
  if (WINDOWS_RESERVED_NAMES.has(upper)) {
    cleaned = `_${cleaned}`;
  }

  return cleaned.slice(0, maxLength).replace(/[.\s]+$/g, '') || 'youtube-video';
}

/**
 * Formats ISO 8601 YouTube duration (e.g., PT1H2M10S) to human-readable string (1:02:10).
 */
export function formatIsoDuration(iso: string): { seconds: number; label: string } {
  const match = iso.match(/^PT(?:(\d{1,4})H)?(?:(\d{1,4})M)?(?:(\d{1,4})S)?$/);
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
 * Builds a unique file path strictly inside `dir` to avoid overwriting or escaping `dir`.
 */
export function getUniqueFilePath(dir: string, baseName: string, ext: string): string {
  const safeBase = sanitizeFilename(baseName);
  const safeExt = ext.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10) || 'mp4';
  ensureDirSync(dir);

  let candidate = assertPathInsideDir(dir, path.join(dir, `${safeBase}.${safeExt}`));
  let counter = 1;
  while (fs.existsSync(candidate)) {
    candidate = assertPathInsideDir(
      dir,
      path.join(dir, `${safeBase} (${counter}).${safeExt}`)
    );
    counter += 1;
  }
  return candidate;
}
