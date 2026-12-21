import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { Request, Response, NextFunction } from 'express';
import { config } from '../config';
import { getDb, isDbConnected } from '../db/connection';

const __dirname =
  typeof import.meta?.url === 'string'
    ? path.dirname(fileURLToPath(import.meta.url))
    : path.resolve(process.cwd(), 'server/utils');
const isServerlessRuntime = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

export const AUTH_COOKIE_NAME = 'inbox_crm_session';

const DATA_DIR =
  process.env.NODE_ENV === 'test' || isServerlessRuntime
    ? path.join(os.tmpdir(), 'inbox-crm-data')
    : path.resolve(__dirname, '../data');
const REVOCATION_FILE = path.join(DATA_DIR, 'revoked-sessions.json');

interface RevocationState {
  revokedJtis: Record<string, number>; // jti -> expiresAtMs
  userCutoffs: Record<string, number>; // userId -> revokedBeforeMs
}

let stateLoaded = false;
let dbTablesReady = false;
const state: RevocationState = {
  revokedJtis: {},
  userCutoffs: {},
};

function loadStateFromDisk(): void {
  if (stateLoaded) return;
  stateLoaded = true;
  try {
    if (fs.existsSync(REVOCATION_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(REVOCATION_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        if (parsed.revokedJtis && typeof parsed.revokedJtis === 'object') {
          state.revokedJtis = parsed.revokedJtis;
        }
        if (parsed.userCutoffs && typeof parsed.userCutoffs === 'object') {
          state.userCutoffs = parsed.userCutoffs;
        }
      }
    }
  } catch {
    // Ignore corrupted fallback file
  }
  pruneExpiredJtis();
}

function pruneExpiredJtis(): void {
  const now = Date.now();
  for (const [jti, expMs] of Object.entries(state.revokedJtis)) {
    if (!Number.isFinite(expMs) || expMs <= now) {
      delete state.revokedJtis[jti];
    }
  }
}

function persistStateToDisk(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(REVOCATION_FILE, JSON.stringify(state), 'utf8');
  } catch {
    // Ignore read-only filesystem errors
  }
}

async function ensureRevocationTables(): Promise<boolean> {
  if (!isDbConnected()) return false;
  if (dbTablesReady) return true;
  try {
    await getDb().$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "revoked_tokens" (
        "jti" TEXT PRIMARY KEY,
        "expires_at" BIGINT NOT NULL
      )
    `);
    await getDb().$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "user_session_cutoffs" (
        "user_id" TEXT PRIMARY KEY,
        "revoked_before_ms" BIGINT NOT NULL
      )
    `);
    dbTablesReady = true;
    return true;
  } catch {
    return false;
  }
}

export function generateJwtId(): string {
  return crypto.randomUUID();
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

export function extractAuthToken(req: Request): { token: string | null; source: 'bearer' | 'cookie' | null } {
  const authHeader = req.headers['authorization'];
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.substring(7).trim();
    if (bearer) return { token: bearer, source: 'bearer' };
  }
  const cookies = parseCookies(req.headers['cookie']);
  const cookieToken = cookies[AUTH_COOKIE_NAME];
  if (cookieToken) return { token: cookieToken, source: 'cookie' };
  return { token: null, source: null };
}

function parseExpiresInSeconds(spec: string): number {
  const m = String(spec || '').trim().match(/^(\d+)([smhd])$/i);
  if (!m) return 24 * 60 * 60;
  const amount = Number(m[1]);
  const unit = m[2].toLowerCase();
  if (unit === 's') return amount;
  if (unit === 'm') return amount * 60;
  if (unit === 'h') return amount * 3600;
  if (unit === 'd') return amount * 86400;
  return 24 * 60 * 60;
}

function isHttpsRequest(req?: Request): boolean {
  if (config.isProd) return true;
  if (!req) return false;
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim().toLowerCase() === 'https') {
    return true;
  }
  return false;
}

export function setSessionCookie(res: Response, token: string, req?: Request): void {
  const maxAge = parseExpiresInSeconds(config.jwtExpiresIn);
  const secureFlag = isHttpsRequest(req) ? '; Secure' : '';
  const cookie = `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureFlag}`;
  res.append('Set-Cookie', cookie);
}

export function clearSessionCookie(res: Response, req?: Request): void {
  const secureFlag = isHttpsRequest(req) ? '; Secure' : '';
  const cookie = `${AUTH_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`;
  res.append('Set-Cookie', cookie);
}

export async function revokeToken(jti: string | undefined, expSec: number | undefined): Promise<void> {
  if (!jti) return;
  loadStateFromDisk();
  pruneExpiredJtis();
  const expiresAtMs =
    typeof expSec === 'number' && Number.isFinite(expSec)
      ? expSec * 1000
      : Date.now() + parseExpiresInSeconds(config.jwtExpiresIn) * 1000;
  state.revokedJtis[jti] = expiresAtMs;
  persistStateToDisk();

  if (await ensureRevocationTables()) {
    try {
      await getDb().$executeRawUnsafe(
        `INSERT INTO "revoked_tokens" ("jti", "expires_at") VALUES ($1, $2)
         ON CONFLICT ("jti") DO UPDATE SET "expires_at" = EXCLUDED."expires_at"`,
        jti,
        Math.floor(expiresAtMs)
      );
      await getDb().$executeRawUnsafe(
        `DELETE FROM "revoked_tokens" WHERE "expires_at" <= $1`,
        Date.now()
      );
    } catch {
      // Fall back to in-memory + disk state
    }
  }
}

export async function revokeUserSessions(userId: string): Promise<void> {
  if (!userId) return;
  loadStateFromDisk();
  // Use Date.now() + 1ms buffer so tokens issued in the same millisecond are definitely invalidated
  const cutoffMs = Date.now() + 1;
  state.userCutoffs[userId] = cutoffMs;
  persistStateToDisk();

  if (await ensureRevocationTables()) {
    try {
      await getDb().$executeRawUnsafe(
        `INSERT INTO "user_session_cutoffs" ("user_id", "revoked_before_ms") VALUES ($1, $2)
         ON CONFLICT ("user_id") DO UPDATE SET "revoked_before_ms" = EXCLUDED."revoked_before_ms"`,
        userId,
        cutoffMs
      );
    } catch {
      // Fall back to in-memory + disk state
    }
  }
}

export async function isTokenRevoked(
  jti: string | undefined,
  userId: string,
  iatSec: number | undefined,
  iatMs?: number
): Promise<boolean> {
  loadStateFromDisk();
  pruneExpiredJtis();

  if (jti && state.revokedJtis[jti] && state.revokedJtis[jti] > Date.now()) {
    return true;
  }

  const localCutoff = state.userCutoffs[userId];
  const tokenIssuedAtMs =
    typeof iatMs === 'number' && Number.isFinite(iatMs)
      ? iatMs
      : typeof iatSec === 'number' && Number.isFinite(iatSec)
      ? iatSec * 1000
      : 0;
  if (localCutoff && tokenIssuedAtMs < localCutoff) {
    return true;
  }

  if (await ensureRevocationTables()) {
    try {
      if (jti) {
        const rows = await getDb().$queryRawUnsafe<Array<{ jti: string }>>(
          `SELECT "jti" FROM "revoked_tokens" WHERE "jti" = $1 AND "expires_at" > $2 LIMIT 1`,
          jti,
          Date.now()
        );
        if (rows.length > 0) {
          state.revokedJtis[jti] = Date.now() + 3600_000;
          return true;
        }
      }
      const cutoffRows = await getDb().$queryRawUnsafe<Array<{ revoked_before_ms: bigint | number | string }>>(
        `SELECT "revoked_before_ms" FROM "user_session_cutoffs" WHERE "user_id" = $1 LIMIT 1`,
        userId
      );
      if (cutoffRows.length > 0) {
        const dbCutoff = Number(cutoffRows[0].revoked_before_ms);
        if (Number.isFinite(dbCutoff)) {
          state.userCutoffs[userId] = Math.max(state.userCutoffs[userId] || 0, dbCutoff);
          if (tokenIssuedAtMs < dbCutoff) return true;
        }
      }
    } catch {
      // Rely on in-memory + disk state
    }
  }

  return false;
}

const UNSAFE_HTTP_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function isOriginAllowed(originUrl: string, req: Request): boolean {
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originUrl);
  } catch {
    return false;
  }
  const originBase = `${parsedOrigin.protocol}//${parsedOrigin.host}`.toLowerCase();
  if (config.allowedOrigins.some((allowed) => allowed.toLowerCase() === originBase)) {
    return true;
  }
  const hostHeader = typeof req.headers['host'] === 'string' ? req.headers['host'].toLowerCase() : '';
  if (hostHeader && parsedOrigin.host.toLowerCase() === hostHeader) {
    return true;
  }
  if (!config.isProd) {
    const isLocalHost =
      /^(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/i.test(
        parsedOrigin.host
      );
    if (isLocalHost) return true;
  }
  return false;
}

/**
 * CSRF protection for cookie-authenticated unsafe HTTP requests.
 * Requests authenticated purely via Authorization: Bearer or X-API-Key are exempt.
 */
export function verifyCsrfOrigin(req: Request, res: Response, next: NextFunction): void {
  if (!UNSAFE_HTTP_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const { source } = extractAuthToken(req);
  if (source !== 'cookie') {
    next();
    return;
  }

  const origin = typeof req.headers['origin'] === 'string' ? req.headers['origin'].trim() : '';
  const referer = typeof req.headers['referer'] === 'string' ? req.headers['referer'].trim() : '';
  const checkTarget = origin || referer;

  if (!checkTarget) {
    // Allow non-browser same-origin clients that omit Origin/Referer unless strictly cross-site
    next();
    return;
  }

  if (!isOriginAllowed(checkTarget, req)) {
    res.status(403).json({
      success: false,
      message: 'Forbidden: Cross-site request blocked by CSRF origin policy.',
    });
    return;
  }

  next();
}
