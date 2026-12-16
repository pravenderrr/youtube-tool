import type { NextFunction, Request, Response } from 'express';
import { authService, type AuthUser } from '../services/authService.js';
import { UnauthorizedError } from '../utils/errors.js';

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

/**
 * Extracts bearer token from Authorization header or `token` query param (for SSE/file downloads).
 */
export function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): void {
  const authHeader = req.header('authorization');
  let token = '';

  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    token = authHeader.slice(7).trim();
  } else if (typeof req.query.token === 'string') {
    token = req.query.token.trim();
  }

  if (!token) {
    next(new UnauthorizedError('Please sign in to access YouTube Tool.'));
    return;
  }

  try {
    req.user = authService.verifyToken(token);
    next();
  } catch (err) {
    next(err);
  }
}
