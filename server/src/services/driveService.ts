import crypto from 'crypto';
import fs from 'fs';
import { Auth, google } from 'googleapis';
import { env } from '../config/env.js';
import type { DriveFileSummary, GoogleDriveStatus } from '../types/youtube.js';
import { UnauthorizedError, ValidationError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
];

interface StoredDriveSession {
  tokens: Auth.Credentials;
  userEmail?: string;
  userName?: string;
  userAvatar?: string;
  folderId?: string;
}

let runtimeClientId = env.GOOGLE_CLIENT_ID;
let runtimeClientSecret = env.GOOGLE_CLIENT_SECRET;
let runtimeRedirectUri = env.GOOGLE_REDIRECT_URI;
let runtimeFolderName = env.GOOGLE_DRIVE_FOLDER_NAME;
let session: StoredDriveSession | null = null;
const pendingOAuthStates = new Map<string, number>();

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const MAX_UPLOAD_RETRIES = 3;

function isConfigured(): boolean {
  return runtimeClientId.trim().length > 0 && runtimeClientSecret.trim().length > 0;
}

function createOAuthClient() {
  if (!isConfigured()) {
    throw new ValidationError(
      'Google Drive sign-in is not yet configured. Enter your Google OAuth Client ID & Secret in the app.'
    );
  }
  return new google.auth.OAuth2(
    runtimeClientId.trim(),
    runtimeClientSecret.trim(),
    runtimeRedirectUri.trim()
  );
}

/**
 * Creates an authenticated OAuth2 client that automatically persists refreshed tokens.
 */
function createAuthedOAuthClient() {
  if (!session?.tokens) {
    throw new UnauthorizedError('Google Drive is not connected.');
  }
  const oauth2Client = createOAuthClient();
  oauth2Client.setCredentials(session.tokens);
  oauth2Client.on('tokens', (refreshed) => {
    if (!session) return;
    session.tokens = {
      ...session.tokens,
      ...refreshed,
      refresh_token: refreshed.refresh_token ?? session.tokens.refresh_token,
    };
    logger.info('DriveService', 'Refreshed Google Drive OAuth access token.');
  });
  return oauth2Client;
}

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function isTransientError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { code?: string | number; status?: number; response?: { status?: number } };
  const status = anyErr.status ?? anyErr.response?.status;
  if (typeof status === 'number' && (status === 429 || status >= 500)) {
    return true;
  }
  const code = String(anyErr.code ?? '');
  return ['ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'EAI_AGAIN', 'ENOTFOUND'].includes(code);
}

async function withExponentialBackoff<T>(
  operation: () => Promise<T>,
  maxAttempts = MAX_UPLOAD_RETRIES
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !isTransientError(err)) {
        throw err;
      }
      const delayMs = 500 * Math.pow(2, attempt - 1);
      logger.warn(
        'DriveService',
        `Transient Drive error (attempt ${attempt}/${maxAttempts}), retrying in ${delayMs}ms`
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export const driveService = {
  /**
   * Updates Google OAuth credentials at runtime from the app UI.
   */
  setOAuthConfig(clientId: string, clientSecret: string, redirectUri?: string): GoogleDriveStatus {
    const trimmedId = clientId.trim();
    const trimmedSecret = clientSecret.trim();
    if (!trimmedId.endsWith('.apps.googleusercontent.com')) {
      throw new ValidationError(
        'Invalid Google OAuth Client ID. Expected a value ending with ".apps.googleusercontent.com".'
      );
    }
    if (!trimmedSecret) {
      throw new ValidationError('Google OAuth Client Secret is required.');
    }

    runtimeClientId = trimmedId;
    runtimeClientSecret = trimmedSecret;
    if (redirectUri && redirectUri.trim()) {
      runtimeRedirectUri = redirectUri.trim();
    }
    return this.getStatus();
  },

  /**
   * Updates the target Google Drive folder name and resets cached folderId.
   */
  setFolderName(folderName: string): GoogleDriveStatus {
    const trimmed = folderName.trim();
    if (!trimmed || trimmed.length > 120) {
      throw new ValidationError('Google Drive folder name must be 1–120 characters.');
    }
    runtimeFolderName = trimmed;
    if (session) {
      session.folderId = undefined;
    }
    return this.getStatus();
  },

  /**
   * Returns current Google Drive connection & configuration status.
   */
  getStatus(): GoogleDriveStatus {
    return {
      configured: isConfigured(),
      connected: Boolean(session?.tokens?.access_token),
      userEmail: session?.userEmail,
      userName: session?.userName,
      userAvatar: session?.userAvatar,
      folderName: runtimeFolderName,
      folderId: session?.folderId,
    };
  },

  /**
   * Generates the Google OAuth 2.0 authorization URL with a CSRF state nonce.
   */
  getAuthUrl(): string {
    const oauth2Client = createOAuthClient();
    const state = crypto.randomBytes(24).toString('hex');
    pendingOAuthStates.set(state, Date.now() + OAUTH_STATE_TTL_MS);

    return oauth2Client.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent',
      scope: SCOPES,
      state,
    });
  },

  /**
   * Validates OAuth state, exchanges callback code for tokens, and loads user profile + target folder.
   */
  async handleCallback(code: string, state: string): Promise<GoogleDriveStatus> {
    if (!code) {
      throw new ValidationError('Missing authorization code from Google OAuth callback.');
    }

    const expiresAt = pendingOAuthStates.get(state);
    pendingOAuthStates.delete(state);
    if (!state || !expiresAt || expiresAt < Date.now()) {
      throw new UnauthorizedError('Invalid or expired OAuth state parameter.');
    }

    const oauth2Client = createOAuthClient();
    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
    const userInfo = await oauth2.userinfo.get();

    session = {
      tokens,
      userEmail: userInfo.data.email ?? undefined,
      userName: userInfo.data.name ?? undefined,
      userAvatar: userInfo.data.picture ?? undefined,
    };

    session.folderId = await this.ensureTargetFolder();
    logger.info('DriveService', `Connected Google Drive for ${session.userEmail}`);
    return this.getStatus();
  },

  /**
   * Ensures the destination folder exists in the user's Google Drive.
   */
  async ensureTargetFolder(): Promise<string> {
    const oauth2Client = createAuthedOAuthClient();
    const drive = google.drive({ version: 'v3', auth: oauth2Client });

    const safeName = escapeDriveQueryValue(runtimeFolderName);
    const listRes = await withExponentialBackoff(() =>
      drive.files.list({
        q: `name = '${safeName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
        fields: 'files(id, name)',
        spaces: 'drive',
      })
    );

    const existing = listRes.data.files?.[0];
    if (existing?.id) {
      return existing.id;
    }

    const createRes = await withExponentialBackoff(() =>
      drive.files.create({
        requestBody: {
          name: runtimeFolderName,
          mimeType: 'application/vnd.google-apps.folder',
        },
        fields: 'id',
      })
    );

    if (!createRes.data.id) {
      throw new Error('Failed to create destination folder in Google Drive.');
    }

    return createRes.data.id;
  },

  /**
   * Lists files stored inside the app's Google Drive folder.
   */
  async listFolderFiles(): Promise<DriveFileSummary[]> {
    const oauth2Client = createAuthedOAuthClient();
    const drive = google.drive({ version: 'v3', auth: oauth2Client });

    const folderId = session?.folderId ?? (await this.ensureTargetFolder());
    if (session) session.folderId = folderId;

    const safeFolderId = escapeDriveQueryValue(folderId);
    const res = await withExponentialBackoff(() =>
      drive.files.list({
        q: `'${safeFolderId}' in parents and trashed = false`,
        fields: 'files(id, name, size, mimeType, createdTime, webViewLink)',
        orderBy: 'createdTime desc',
        pageSize: 100,
      })
    );

    return (res.data.files ?? []).map((f) => ({
      id: f.id ?? '',
      name: f.name ?? 'Untitled',
      size: f.size ?? undefined,
      mimeType: f.mimeType ?? undefined,
      createdTime: f.createdTime ?? undefined,
      webViewLink:
        f.webViewLink ?? `https://drive.google.com/file/d/${f.id}/view`,
    }));
  },

  /**
   * Streams a local file to the connected Google Drive folder with automatic token refresh
   * and transient-error retries.
   */
  async uploadFile(
    localFilePath: string,
    fileName: string,
    mimeType: string,
    onProgress?: (percent: number) => void
  ): Promise<{ fileId: string; webViewLink: string }> {
    const oauth2Client = createAuthedOAuthClient();
    const drive = google.drive({ version: 'v3', auth: oauth2Client });

    const folderId = session?.folderId ?? (await this.ensureTargetFolder());
    if (session) session.folderId = folderId;

    const totalSize = fs.existsSync(localFilePath)
      ? fs.statSync(localFilePath).size
      : 0;

    const response = await withExponentialBackoff(async () => {
      const readStream = fs.createReadStream(localFilePath);
      let uploaded = 0;

      if (onProgress && totalSize > 0) {
        readStream.on('data', (chunk: Buffer | string) => {
          uploaded += typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk.length;
          onProgress(Math.min(100, Math.round((uploaded / totalSize) * 100)));
        });
      }

      try {
        return await drive.files.create({
          requestBody: {
            name: fileName,
            parents: [folderId],
          },
          media: {
            mimeType,
            body: readStream,
          },
          fields: 'id, webViewLink',
        });
      } finally {
        readStream.destroy();
      }
    });

    const fileId = response.data.id;
    if (!fileId) {
      throw new Error('Google Drive upload did not return a file ID.');
    }

    return {
      fileId,
      webViewLink:
        response.data.webViewLink ?? `https://drive.google.com/file/d/${fileId}/view`,
    };
  },

  /**
   * Clears the stored Google Drive session.
   */
  disconnect(): GoogleDriveStatus {
    session = null;
    logger.info('DriveService', 'Disconnected Google Drive session.');
    return this.getStatus();
  },
};
