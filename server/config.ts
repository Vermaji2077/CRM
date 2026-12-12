import dotenv from 'dotenv';
dotenv.config();

const nodeEnv = process.env.NODE_ENV || 'development';
const isProd = nodeEnv === 'production' || process.argv.includes('--prod');

const extraOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const rawSuperAdmins = process.env.SUPER_ADMIN_EMAILS;
const superAdminEmails = (
  rawSuperAdmins !== undefined ? rawSuperAdmins : 'admin@inboxinfotech.com'
)
  .split(',')
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

const parsedPoolLimit = parseInt(process.env.DATABASE_POOL_LIMIT || '10', 10);
const databasePoolLimit = Number.isFinite(parsedPoolLimit)
  ? Math.max(2, Math.min(30, parsedPoolLimit))
  : 10;

const rawDatabaseUrl = (process.env.DATABASE_URL || '').trim();
const rawDirectUrl = (process.env.DIRECT_URL || '').trim();

export const config = {
  nodeEnv,
  isProd,
  port: parseInt(process.env.PORT || '5000', 10),
  databaseUrl: rawDatabaseUrl,
  directDatabaseUrl: rawDirectUrl,
  databaseSsl: process.env.DATABASE_SSL !== 'false',
  databasePoolLimit,
  superAdminEmails,
  jwtSecret: process.env.JWT_SECRET || 'inbox_crm_jwt_super_secret_key_2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  saltRounds: 8,
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:3000',
  allowedOrigins: Array.from(
    new Set([
      process.env.CLIENT_ORIGIN || 'http://localhost:3000',
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://localhost:5000',
      'http://127.0.0.1:5000',
      ...extraOrigins,
    ])
  ),
};

export function isSuperAdminEmail(email?: string): boolean {
  if (!email) return false;
  return config.superAdminEmails.includes(email.trim().toLowerCase());
}

export function resolveEffectiveRole<T extends string>(email: string | undefined, storedRole: T): T {
  if (isSuperAdminEmail(email)) {
    return 'Super Admin' as T;
  }
  return (storedRole === 'Super Admin' ? 'Admin' : storedRole) as T;
}

if (isProd && !process.env.JWT_SECRET) {
  console.warn('⚠️ SECURITY NOTICE: Running in production without an explicit JWT_SECRET environment variable.');
}
