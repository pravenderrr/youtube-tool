import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '../..');
const workspaceRoot = path.resolve(serverRoot, '..');

// Load server/.env first, then fallback to workspace root .env
dotenv.config({ path: path.join(serverRoot, '.env') });
dotenv.config({ path: path.join(workspaceRoot, '.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CLIENT_ORIGIN: z.string().url().default('http://localhost:5173'),
  DOWNLOAD_DIR: z.string().min(1).default(path.join(workspaceRoot, 'downloads')),
  MAX_CONCURRENT_DOWNLOADS: z.coerce.number().int().min(1).max(10).default(3),
  YOUTUBE_API_KEY: z.string().default(''),
  GOOGLE_CLIENT_ID: z.string().default(''),
  GOOGLE_CLIENT_SECRET: z.string().default(''),
  GOOGLE_REDIRECT_URI: z
    .string()
    .url()
    .default('http://localhost:4000/api/v1/drive/callback'),
  GOOGLE_DRIVE_FOLDER_NAME: z.string().min(1).default('YouTube Tool Downloads'),
  APP_ADMIN_EMAIL: z.string().email().default('admin@localhost.local'),
  APP_ADMIN_PASSWORD: z.string().min(6).default('change-me-local'),
  AUTH_SECRET: z.string().default(''),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error(
    '[Startup Error] Invalid environment configuration:',
    JSON.stringify(parsed.error.flatten().fieldErrors, null, 2)
  );
  process.exit(1);
}

const resolvedSecret =
  parsed.data.AUTH_SECRET.trim().length >= 16
    ? parsed.data.AUTH_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

/**
 * Validated, immutable application environment configuration.
 */
export const env = Object.freeze({
  ...parsed.data,
  AUTH_SECRET: resolvedSecret,
  DOWNLOAD_DIR: path.resolve(parsed.data.DOWNLOAD_DIR),
  isYouTubeApiConfigured: parsed.data.YOUTUBE_API_KEY.trim().length > 0,
  isGoogleDriveConfigured:
    parsed.data.GOOGLE_CLIENT_ID.trim().length > 0 &&
    parsed.data.GOOGLE_CLIENT_SECRET.trim().length > 0,
});
