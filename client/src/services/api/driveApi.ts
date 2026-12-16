import type { GoogleDriveStatus } from '../../types/youtube';
import { apiRequest } from './apiClient';

export interface DriveFileSummary {
  id: string;
  name: string;
  size?: string;
  mimeType?: string;
  createdTime?: string;
  webViewLink?: string;
}

export const driveApi = {
  getStatus(): Promise<GoogleDriveStatus> {
    return apiRequest<GoogleDriveStatus>('/drive/status');
  },

  saveConfig(payload: {
    clientId: string;
    clientSecret: string;
    redirectUri?: string;
  }): Promise<GoogleDriveStatus> {
    return apiRequest<GoogleDriveStatus>('/drive/config', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  saveFolder(folderName: string): Promise<GoogleDriveStatus> {
    return apiRequest<GoogleDriveStatus>('/drive/folder', {
      method: 'POST',
      body: JSON.stringify({ folderName }),
    });
  },

  getAuthUrl(): Promise<{ url: string }> {
    return apiRequest<{ url: string }>('/drive/auth-url');
  },

  listFiles(): Promise<DriveFileSummary[]> {
    return apiRequest<DriveFileSummary[]>('/drive/files');
  },

  disconnect(): Promise<GoogleDriveStatus> {
    return apiRequest<GoogleDriveStatus>('/drive/disconnect', {
      method: 'POST',
    });
  },
};
