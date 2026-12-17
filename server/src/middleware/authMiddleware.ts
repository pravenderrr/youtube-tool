import type { NextFunction, Request, Response } from 'express';
import { authService, type AuthUser } from '../services/authService.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

/**
 * Extracts bearer token from Authorization header and verifies it.
 * Differentiates 401 (missing/invalid/expired token) from 403 (forbidden).
 */
export function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): void {
  const authHeader = req.header('authorization');
  if (!authHeader) {
    next(new UnauthorizedError('Please sign in to access YouTube Tool.'));
    return;
  }

  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    next(new ForbiddenError('Unsupported authorization scheme. Expected Bearer token.'));
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    next(new UnauthorizedError('Missing bearer token.'));
    return;
  }

  try {
    req.user = authService.verifyToken(token);
    next();
  } catch (err) {
    next(err);
  }
}
