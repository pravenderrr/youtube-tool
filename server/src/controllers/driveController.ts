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
      clientId: z
        .string()
        .trim()
        .min(1, 'Google OAuth Client ID is required.')
        .max(256)
        .refine((v) => v.endsWith('.apps.googleusercontent.com'), {
          message: 'Client ID must end with ".apps.googleusercontent.com".',
        }),
      clientSecret: z
        .string()
        .trim()
        .min(1, 'Google OAuth Client Secret is required.')
        .max(256),
      redirectUri: z.string().trim().url('Invalid redirect URI.').optional(),
    });
    const { clientId, clientSecret, redirectUri } = schema.parse(req.body);
    const status = driveService.setOAuthConfig(clientId, clientSecret, redirectUri);
    res.json({ success: true, data: status });
  },

  /**
   * POST /api/v1/drive/folder
   */
  async saveFolder(req: Request, res: Response): Promise<void> {
    const schema = z.object({
      folderName: z.string().trim().min(1, 'Folder name is required.').max(120),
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
    const querySchema = z.object({
      code: z.string().max(2048).optional(),
      state: z.string().max(256).optional(),
      error: z.string().max(256).optional(),
    });
    const { code, state, error } = querySchema.parse(req.query);

    if (error) {
      res.redirect(`${env.CLIENT_ORIGIN}/?drive_error=${encodeURIComponent(error)}`);
      return;
    }

    await driveService.handleCallback(code ?? '', state ?? '');
    const originJson = JSON.stringify(env.CLIENT_ORIGIN);
    const fallbackUrlJson = JSON.stringify(`${env.CLIENT_ORIGIN}/?drive_connected=true`);
    res.send(`<!doctype html><html><body><script>
      if (window.opener) {
        window.opener.postMessage({ type: 'drive_connected', success: true }, ${originJson});
        window.close();
      } else {
        window.location.replace(${fallbackUrlJson});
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
