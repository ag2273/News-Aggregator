import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MiddlewareHandler } from 'hono';
import { findUserById, toSafeUser, type SafeUser } from './users.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** The fixed secret used only by the test suite, so tests never touch the disk. */
const TEST_SECRET = 'test-only-secret';

/**
 * Where the session secret is kept when it is not given in the environment.
 *
 * Why a file: production used to run with no AUTH_SECRET at all, so sessions were
 * signed with a fallback string that is printed in this public repository, and
 * anyone could have forged a token for any account. The secret must be set, must
 * be random, and must survive restarts and deploys (a new secret signs every user
 * out). A file under DATA_DIR does all three without a manual step on the host.
 */
export function authSecretCandidates(env: NodeJS.ProcessEnv = process.env): string[] {
  const rawDataDir = env['DATA_DIR'] || env['RAILWAY_VOLUME_MOUNT_PATH'];
  const dataDir = rawDataDir ? path.resolve(rawDataDir) : path.resolve(__dirname, '../../data');
  const files = [path.join(dataDir, 'secrets', 'auth-secret'), path.join(dataDir, 'auth-secret')];
  return env['AUTH_SECRET_FILE'] ? [env['AUTH_SECRET_FILE'], ...files] : files;
}

/**
 * Resolve the session secret, in order:
 *   1. AUTH_SECRET in the environment;
 *   2. the first existing, non-empty candidate file (AUTH_SECRET_FILE first);
 *   3. a new random secret written to the first candidate that accepts it.
 * If nothing can be written, the random secret is used for this process only and
 * the failure is logged: sessions then end at the next restart, which is safer than
 * a guessable secret.
 */
export function resolveAuthSecret(env: NodeJS.ProcessEnv = process.env): string {
  const fromEnv = env['AUTH_SECRET']?.trim();
  if (fromEnv) return fromEnv;
  if (env['NODE_ENV'] === 'test') return TEST_SECRET;

  const candidates = authSecretCandidates(env);
  for (const file of candidates) {
    try {
      const value = fs.readFileSync(file, 'utf8').trim();
      if (value) return value;
    } catch {
      // missing or unreadable: try the next one
    }
  }

  const secret = crypto.randomBytes(32).toString('base64url');
  for (const file of candidates) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, secret + '\n', { mode: 0o600, flag: 'wx' });
      console.log(`[auth] generated a new session secret at ${file}; existing sessions are signed out`);
      return secret;
    } catch {
      // not writable (or created meanwhile): try the next one
    }
  }
  console.error('[auth] ERROR: could not store a session secret; sessions will end at the next restart');
  return secret;
}

const AUTH_SECRET = resolveAuthSecret();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: unknown): email is string {
  return typeof email === 'string' && EMAIL_REGEX.test(email.trim());
}

export function isValidPassword(password: unknown): password is string {
  return typeof password === 'string' && password.length >= 8;
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, stored: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const [salt, key] = stored.split(':');
    if (!salt || !key) return resolve(false);
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      const keyBuffer = Buffer.from(key, 'hex');
      if (keyBuffer.length !== derivedKey.length) return resolve(false);
      resolve(crypto.timingSafeEqual(keyBuffer, derivedKey));
    });
  });
}

export function createToken(userId: string): string {
  const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000; // ~30 days
  const payload = Buffer.from(JSON.stringify({ userId, exp: expiresAt })).toString('base64url');
  const hmac = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
  return `${payload}.${hmac}`;
}

export function verifyToken(token: string): { userId: string } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadStr, signature] = parts;
  if (!payloadStr || !signature) return null;

  const expectedSig = crypto.createHmac('sha256', AUTH_SECRET).update(payloadStr).digest('base64url');
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(payloadStr, 'base64url').toString('utf8'));
    if (!payload.userId || typeof payload.exp !== 'number') return null;
    if (Date.now() > payload.exp) return null;
    return { userId: payload.userId };
  } catch {
    return null;
  }
}

/**
 * Extracts and verifies the user ID from an Authorization header ("Bearer <token>").
 * Returns the verified userId or null if invalid/missing.
 */
export function extractUserId(authHeader?: string): string | null {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const session = verifyToken(token);
  return session ? session.userId : null;
}

export interface AuthContextVariables {
  userId: string;
  user: SafeUser;
}

/**
 * Auth middleware helper: verifies Bearer token, finds user, and attaches
 * userId and user to Hono context. Future protected routes (T5 follow, T6 save)
 * reuse this.
 */
export const authMiddleware: MiddlewareHandler<{ Variables: AuthContextVariables }> = async (
  c,
  next,
) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  const user = findUserById(userId);
  if (!user) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  c.set('userId', user.id);
  c.set('user', toSafeUser(user));
  await next();
};
