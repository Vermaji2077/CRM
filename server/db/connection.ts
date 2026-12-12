import { PrismaClient } from '@prisma/client';
import { config } from '../config';

let prismaInstance: PrismaClient | null = null;
let isConnected = false;
let databaseNameLabel = 'neondb';

function isTransientNeonCloseError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '');
  const code = String((err as any)?.code || '');
  return (
    code === 'P1017' ||
    code === 'P1001' ||
    msg.includes('kind: Closed') ||
    msg.includes('Server has closed the connection') ||
    msg.includes('Connection terminated unexpectedly') ||
    msg.includes('ECONNRESET')
  );
}

function buildNeonReadyUrl(rawUrl: string): {
  url: string;
  useSsl: boolean;
  isPooled: boolean;
  host: string;
  dbName: string;
} {
  const lower = rawUrl.toLowerCase();
  const isPrismaAccelerate = lower.startsWith('prisma://') || lower.startsWith('prisma+postgres://');
  const sslExplicitlyDisabled =
    process.env.DATABASE_SSL === 'false' || lower.includes('sslmode=disable');

  const useSsl = !sslExplicitlyDisabled && (config.databaseSsl || lower.includes('sslmode=require'));

  let effectiveUrl = rawUrl;
  let host = 'neon.tech:5432';
  let dbName = 'neondb';
  let isPooled = false;

  try {
    const parsed = new URL(rawUrl);
    host = `${parsed.hostname}:${parsed.port || '5432'}`;
    dbName = parsed.pathname.replace(/^\//, '') || 'neondb';
    isPooled = parsed.hostname.toLowerCase().includes('-pooler.');

    if (!isPrismaAccelerate) {
      if (useSsl && !parsed.searchParams.has('sslmode')) {
        parsed.searchParams.set('sslmode', 'require');
      }
      if (isPooled && !parsed.searchParams.has('pgbouncer')) {
        parsed.searchParams.set('pgbouncer', 'true');
      }
      if (!parsed.searchParams.has('connect_timeout')) {
        parsed.searchParams.set('connect_timeout', '10');
      }
      if (!parsed.searchParams.has('connection_limit')) {
        parsed.searchParams.set('connection_limit', String(config.databasePoolLimit));
      }
      if (!parsed.searchParams.has('pool_timeout')) {
        parsed.searchParams.set('pool_timeout', '20');
      }
      effectiveUrl = parsed.toString();
    }
  } catch {
    // Keep rawUrl if custom connection syntax is used
  }

  return { url: effectiveUrl, useSsl, isPooled, host, dbName };
}

export const safeUserSelect = {
  id: true,
  organizationId: true,
  name: true,
  email: true,
  role: true,
  department: true,
  phone: true,
  avatarUrl: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} as const;

export function stripPasswordHash<T extends { passwordHash?: unknown }>(
  user: T
): Omit<T, 'passwordHash'> {
  const { passwordHash: _omitted, ...safe } = user;
  return safe;
}

export async function connectDatabase(): Promise<boolean> {
  if (isConnected && prismaInstance) return true;

  if (!config.databaseUrl) {
    console.warn('\n⚠️ Neon PostgreSQL Notice: DATABASE_URL is not set.');
    console.warn('   Set your Neon connection string in .env, then run `npm run db:push`.');
    return false;
  }

  const conn = buildNeonReadyUrl(config.databaseUrl);
  try {
    const baseClient = new PrismaClient({
      datasources: {
        db: { url: conn.url },
      },
      log: [
        { emit: 'event', level: 'error' },
        ...(config.nodeEnv === 'development'
          ? [{ emit: 'event' as const, level: 'warn' as const }]
          : []),
      ],
    });

    // Neon Serverless suspends idle computes/sockets after ~5m; suppress harmless pool-eviction noise
    // while keeping genuine database errors visible.
    baseClient.$on('error', (event) => {
      if (isTransientNeonCloseError(event)) return;
      console.error('Prisma Neon error:', event.message);
    });
    if (config.nodeEnv === 'development') {
      baseClient.$on('warn', (event) => {
        if (isTransientNeonCloseError(event)) return;
        console.warn('Prisma Neon warning:', event.message);
      });
    }

    const resilientClient = baseClient.$extends({
      query: {
        async $allOperations({ args, query }) {
          try {
            return await query(args);
          } catch (err) {
            if (isTransientNeonCloseError(err)) {
              await new Promise((resolve) => setTimeout(resolve, 150));
              return await query(args);
            }
            throw err;
          }
        },
      },
    });

    prismaInstance = resilientClient as unknown as PrismaClient;

    await prismaInstance.$connect();
    // Warm up Prisma query engine & Neon pooled TLS connection
    await Promise.all([
      prismaInstance.$queryRaw`SELECT 1`,
      prismaInstance.organization.findFirst({ select: { id: true } }),
    ]).catch(() => {});

    isConnected = true;
    databaseNameLabel = conn.dbName;
    console.log(`🔷 Prisma + Neon PostgreSQL Connected successfully to database: ${conn.dbName}`);
    console.log(
      `📡 Neon Host: ${conn.host} (SSL: ${conn.useSsl ? 'enabled' : 'disabled'}${
        conn.isPooled ? ', PgBouncer: active' : ''
      })`
    );
    return true;
  } catch (err: any) {
    isConnected = false;
    if (prismaInstance) {
      await prismaInstance.$disconnect().catch(() => {});
      prismaInstance = null;
    }
    console.warn('\n⚠️ Prisma Neon PostgreSQL Connection Notice:');
    console.warn(`   Could not connect to Neon PostgreSQL at "${conn.host}/${conn.dbName}".`);
    console.warn(`   Reason: ${err.message}`);
    console.warn('   💡 Tip: To connect Prisma to Neon:');
    console.warn('      1. Set your Neon DATABASE_URL in .env (with sslmode=require), then');
    console.warn('      2. Run `npx prisma db push` (or `npm run db:push`) to create tables');
    console.warn('   The server will continue running and serve via resilient local fallback.\n');
    return false;
  }
}

export function getDb(): PrismaClient {
  if (!prismaInstance) {
    throw new Error('Prisma PostgreSQL client is not connected.');
  }
  return prismaInstance;
}

export function getDatabaseName(): string {
  return databaseNameLabel;
}

export function isDbConnected(): boolean {
  return isConnected && prismaInstance !== null;
}

export async function closeDatabase(): Promise<void> {
  isConnected = false;
  if (prismaInstance) {
    await prismaInstance.$disconnect().catch(() => {});
    prismaInstance = null;
  }
}
