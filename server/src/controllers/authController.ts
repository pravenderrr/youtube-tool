import type { Request, Response } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.js';
import { authService } from '../services/authService.js';
import { UnauthorizedError } from '../utils/errors.js';

export const authController = {
  async login(req: Request, res: Response): Promise<void> {
    const schema = z.object({
      email: z.string().trim().email('Please enter a valid email address.').max(254),
      password: z.string().min(1, 'Password is required.').max(256),
    });
    const { email, password } = schema.parse(req.body);
    const result = authService.login(email, password);
    res.json({ success: true, data: result });
  },

  async me(req: AuthenticatedRequest, res: Response): Promise<void> {
    if (!req.user) {
      throw new UnauthorizedError();
    }
    res.json({ success: true, data: { user: req.user } });
  },

  async changePassword(req: AuthenticatedRequest, res: Response): Promise<void> {
    if (!req.user) {
      throw new UnauthorizedError();
    }
    const schema = z.object({
      currentPassword: z.string().min(1).max(256),
      newPassword: z.string().min(6).max(256),
    });
    const { currentPassword, newPassword } = schema.parse(req.body);
    authService.changePassword(req.user.email, currentPassword, newPassword);
    res.json({ success: true, data: { updated: true } });
  },
};
