import type { Request, Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { driveService } from '../services/driveService.js';

export const driveController = {
  /**
   * GET /api/v1/drive/status
   */
  async status(_req: Request, res: Response): Promise<void> {
    res.json({ success: true, data: driveService.getStatus() });
  },

  /**
   * POST /api/v1/drive/config
   */
  async saveConfig(req: Request, res: Response): Promise<void> {
    const schema = z.object({
      clientId: z.string().min(1, 'Google OAuth Client ID is required.'),
      clientSecret: z.string().min(1, 'Google OAuth Client Secret is required.'),
      redirectUri: z.string().optional(),
    });
    const { clientId, clientSecret, redirectUri } = schema.parse(req.body);
    const status = driveService.setOAuthConfig(clientId, clientSecret, redirectUri);
    res.json({ success: true, data: status });
  },

  async saveFolder(req: Request, res: Response): Promise<void> {
    const schema = z.object({
      folderName: z.string().min(1, 'Folder name is required.'),
    });
    const { folderName } = schema.parse(req.body);
    const status = driveService.setFolderName(folderName);
    res.json({ success: true, data: status });
  },

  /**
   * GET /api/v1/drive/auth-url
   */
  async authUrl(_req: Request, res: Response): Promise<void> {
    const url = driveService.getAuthUrl();
    res.json({ success: true, data: { url } });
  },

  /**
   * GET /api/v1/drive/callback
   */
  async callback(req: Request, res: Response): Promise<void> {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const error = typeof req.query.error === 'string' ? req.query.error : '';

    if (error) {
      res.redirect(`${env.CLIENT_ORIGIN}/?drive_error=${encodeURIComponent(error)}`);
      return;
    }

    await driveService.handleCallback(code);
    res.send(`<!doctype html><html><body><script>
      if (window.opener) {
        window.opener.postMessage({ type: 'drive_connected', success: true }, '${env.CLIENT_ORIGIN}');
        window.close();
      } else {
        window.location.replace('${env.CLIENT_ORIGIN}/?drive_connected=true');
      }
    </script><p>Google Drive connected. You can close this window.</p></body></html>`);
  },

  /**
   * GET /api/v1/drive/files
   */
  async listFiles(_req: Request, res: Response): Promise<void> {
    const files = await driveService.listFolderFiles();
    res.json({ success: true, data: files });
  },

  /**
   * POST /api/v1/drive/disconnect
   */
  async disconnect(_req: Request, res: Response): Promise<void> {
    const status = driveService.disconnect();
    res.json({ success: true, data: status });
  },
};
