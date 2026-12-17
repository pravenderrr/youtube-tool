import crypto from 'crypto';
import { env } from '../config/env.js';
import { UnauthorizedError, ValidationError } from '../utils/errors.js';

export interface AuthUser {
  email: string;
  name: string;
}

interface UserRecord {
  email: string;
  name: string;
  salt: string;
  passwordHash: string;
}

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function createRecord(email: string, password: string, name: string): UserRecord {
  const salt = crypto.randomBytes(16).toString('hex');
  return {
    email: email.toLowerCase(),
    name,
    salt,
    passwordHash: hashPassword(password, salt),
  };
}

// Seed initial credentials
const users = new Map<string, UserRecord>();
const initialUser = createRecord(
  env.APP_ADMIN_EMAIL,
  env.APP_ADMIN_PASSWORD,
  'Admin'
);
users.set(initialUser.email, initialUser);

function signPayload(payloadB64: string): string {
  return crypto
    .createHmac('sha256', env.AUTH_SECRET)
    .update(payloadB64)
    .digest('base64url');
}

export const authService = {
  /**
   * Authenticates email + password and returns a signed session token.
   */
  login(email: string, password: string): { token: string; user: AuthUser } {
    const normalized = email.trim().toLowerCase();
    const record = users.get(normalized);
    if (!record) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    const candidateHash = hashPassword(password, record.salt);
    const a = Buffer.from(candidateHash, 'hex');
    const b = Buffer.from(record.passwordHash, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    const payload = {
      email: record.email,
      name: record.name,
      exp: Date.now() + TOKEN_TTL_MS,
    };
    const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = signPayload(payloadB64);

    return {
      token: `${payloadB64}.${sig}`,
      user: { email: record.email, name: record.name },
    };
  },

  /**
   * Verifies a signed session token and returns the authenticated user.
   */
  verifyToken(token: string): AuthUser {
    if (!token || token.length > 2048) {
      throw new UnauthorizedError('Invalid session token.');
    }

    const parts = token.split('.');
    if (parts.length !== 2) {
      throw new UnauthorizedError('Invalid session token.');
    }

    const [payloadB64, sig] = parts;
    const expectedSig = signPayload(payloadB64);
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);

    if (
      sigBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(sigBuf, expectedBuf)
    ) {
      throw new UnauthorizedError('Invalid session signature.');
    }

    let decoded: { email?: unknown; name?: unknown; exp?: unknown };
    try {
      decoded = JSON.parse(
        Buffer.from(payloadB64, 'base64url').toString('utf8')
      ) as { email?: unknown; name?: unknown; exp?: unknown };
    } catch {
      throw new UnauthorizedError('Malformed session payload.');
    }

    if (
      typeof decoded.email !== 'string' ||
      typeof decoded.name !== 'string' ||
      typeof decoded.exp !== 'number' ||
      decoded.exp < Date.now()
    ) {
      throw new UnauthorizedError('Session has expired. Please sign in again.');
    }

    return { email: decoded.email, name: decoded.name };
  },

  /**
   * Allows updating the user's password after verifying the current password.
   */
  changePassword(
    email: string,
    currentPassword: string,
    newPassword: string
  ): void {
    if (newPassword.length < 6) {
      throw new ValidationError('New password must be at least 6 characters.');
    }
    this.login(email, currentPassword);
    const existing = users.get(email.toLowerCase());
    if (!existing) {
      throw new UnauthorizedError('User account not found.');
    }
    users.set(
      existing.email,
      createRecord(existing.email, newPassword, existing.name)
    );
  },
};
