import dotenv from 'dotenv';
dotenv.config();

const nodeEnv = process.env.NODE_ENV || 'development';
const isProd = nodeEnv === 'production' || process.argv.includes('--prod');

const extraOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const vercelOrigins = [
  process.env.VERCEL_PROJECT_PRODUCTION_URL,
  process.env.VERCEL_BRANCH_URL,
  process.env.VERCEL_URL,
]
  .map((host) => (host || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, ''))
  .filter(Boolean)
  .map((host) => `https://${host}`);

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

const PLACEHOLDER_JWT_SECRETS = new Set([
  'replace_with_a_strong_random_jwt_secret',
  'inbox_crm_jwt_super_secret_key_2026',
  'secret',
  'changeme',
]);

function resolveJwtSecret(): string {
  const configured = (process.env.JWT_SECRET || '').trim();
  if (isProd) {
    if (!configured || configured.length < 32 || PLACEHOLDER_JWT_SECRETS.has(configured)) {
      throw new Error(
        'FATAL SECURITY CONFIG: JWT_SECRET must be set to a strong random secret (>= 32 chars) in production.'
      );
    }
    return configured;
  }
  return configured || 'dev_only_insecure_fallback_change_in_env';
}

export const config = {
  nodeEnv,
  isProd,
  port: parseInt(process.env.PORT || '5000', 10),
  databaseUrl: rawDatabaseUrl,
  directDatabaseUrl: rawDirectUrl,
  databaseSsl: process.env.DATABASE_SSL !== 'false',
  databasePoolLimit,
  superAdminEmails,
  allowPublicRegistration:
    process.env.ALLOW_PUBLIC_REGISTRATION !== undefined
      ? process.env.ALLOW_PUBLIC_REGISTRATION === 'true'
      : !isProd,
  jwtSecret: resolveJwtSecret(),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
  saltRounds: 8,
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:3000',
  allowedOrigins: Array.from(
    new Set([
      process.env.CLIENT_ORIGIN || 'http://localhost:3000',
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://localhost:5000',
      'http://127.0.0.1:5000',
      ...vercelOrigins,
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

if (!isProd && !process.env.JWT_SECRET && nodeEnv !== 'test') {
  console.warn('⚠️ SECURITY NOTICE: Using dev-only JWT fallback. Set a strong JWT_SECRET in .env.');
}
