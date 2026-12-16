import fs from 'fs';
import { Auth, google } from 'googleapis';
import { env } from '../config/env.js';
import type { GoogleDriveStatus } from '../types/youtube.js';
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

export interface DriveFileSummary {
  id: string;
  name: string;
  size?: string;
  mimeType?: string;
  createdTime?: string;
  webViewLink?: string;
}

let runtimeClientId = env.GOOGLE_CLIENT_ID;
let runtimeClientSecret = env.GOOGLE_CLIENT_SECRET;
let runtimeRedirectUri = env.GOOGLE_REDIRECT_URI;
let runtimeFolderName = env.GOOGLE_DRIVE_FOLDER_NAME;
let session: StoredDriveSession | null = null;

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

export const driveService = {
  /**
   * Updates Google OAuth credentials at runtime from the app UI.
   */
  setOAuthConfig(clientId: string, clientSecret: string, redirectUri?: string): GoogleDriveStatus {
    runtimeClientId = clientId.trim();
    runtimeClientSecret = clientSecret.trim();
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
    if (!trimmed) {
      throw new ValidationError('Google Drive folder name cannot be empty.');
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
   * Generates the Google OAuth 2.0 authorization URL.
   */
  getAuthUrl(): string {
    const oauth2Client = createOAuthClient();
    return oauth2Client.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent',
      scope: SCOPES,
    });
  },

  /**
   * Exchanges OAuth callback code for tokens and loads user profile + target folder.
   */
  async handleCallback(code: string): Promise<GoogleDriveStatus> {
    if (!code) {
      throw new ValidationError('Missing authorization code from Google OAuth callback.');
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
    if (!session?.tokens) {
      throw new UnauthorizedError('Google Drive is not connected.');
    }

    const oauth2Client = createOAuthClient();
    oauth2Client.setCredentials(session.tokens);
    const drive = google.drive({ version: 'v3', auth: oauth2Client });

    const safeName = runtimeFolderName.replace(/'/g, "\\'");
    const listRes = await drive.files.list({
      q: `name = '${safeName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
      fields: 'files(id, name)',
      spaces: 'drive',
    });

    const existing = listRes.data.files?.[0];
    if (existing?.id) {
      return existing.id;
    }

    const createRes = await drive.files.create({
      requestBody: {
        name: runtimeFolderName,
        mimeType: 'application/vnd.google-apps.folder',
      },
      fields: 'id',
    });

    if (!createRes.data.id) {
      throw new Error('Failed to create destination folder in Google Drive.');
    }

    return createRes.data.id;
  },

  /**
   * Lists files stored inside the app's Google Drive folder.
   */
  async listFolderFiles(): Promise<DriveFileSummary[]> {
    if (!session?.tokens) {
      throw new UnauthorizedError('Google Drive is not connected.');
    }

    const oauth2Client = createOAuthClient();
    oauth2Client.setCredentials(session.tokens);
    const drive = google.drive({ version: 'v3', auth: oauth2Client });

    const folderId = session.folderId ?? (await this.ensureTargetFolder());
    session.folderId = folderId;

    const res = await drive.files.list({
      q: `'${folderId}' in parents and trashed = false`,
      fields: 'files(id, name, size, mimeType, createdTime, webViewLink)',
      orderBy: 'createdTime desc',
      pageSize: 100,
    });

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
   * Uploads a local file to the connected Google Drive folder.
   */
  async uploadFile(
    localFilePath: string,
    fileName: string,
    mimeType: string
  ): Promise<{ fileId: string; webViewLink: string }> {
    if (!session?.tokens) {
      throw new UnauthorizedError('Google Drive is not connected. Please sign in first.');
    }

    const oauth2Client = createOAuthClient();
    oauth2Client.setCredentials(session.tokens);
    const drive = google.drive({ version: 'v3', auth: oauth2Client });

    const folderId = session.folderId ?? (await this.ensureTargetFolder());
    session.folderId = folderId;

    const response = await drive.files.create({
      requestBody: {
        name: fileName,
        parents: [folderId],
      },
      media: {
        mimeType,
        body: fs.createReadStream(localFilePath),
      },
      fields: 'id, webViewLink',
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
