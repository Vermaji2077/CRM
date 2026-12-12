import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { config } from './config';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveSchemaPushUrl(rawUrl: string, directUrl?: string): string {
  const source = (directUrl || rawUrl).trim();
  if (!source) return source;
  try {
    const parsed = new URL(source);
    if (
      !directUrl &&
      parsed.hostname.toLowerCase().endsWith('.neon.tech') &&
      parsed.hostname.toLowerCase().includes('-pooler.')
    ) {
      parsed.hostname = parsed.hostname.replace('-pooler.', '.');
    }
    parsed.searchParams.delete('pgbouncer');
    if (process.env.DATABASE_SSL !== 'false' && !parsed.searchParams.has('sslmode')) {
      parsed.searchParams.set('sslmode', 'require');
    }
    return parsed.toString();
  } catch {
    return source;
  }
}

async function runPrismaSchemaSync(): Promise<void> {
  if (process.env.PRISMA_DB_PUSH === 'false' || !config.databaseUrl) {
    return;
  }

  const prismaBin = path.resolve(
    process.cwd(),
    process.platform === 'win32' ? 'node_modules/.bin/prisma.cmd' : 'node_modules/.bin/prisma'
  );
  if (!fs.existsSync(prismaBin)) {
    console.warn('⚠️ Prisma CLI not found in container; skipping automatic schema push.');
    return;
  }

  const effectiveUrl = resolveSchemaPushUrl(config.databaseUrl, config.directDatabaseUrl);

  const maxAttempts = 5;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      console.log(`🔄 Syncing Prisma schema to Neon PostgreSQL (attempt ${attempt}/${maxAttempts})...`);
      execFileSync(prismaBin, ['db', 'push', '--skip-generate'], {
        stdio: 'inherit',
        env: { ...process.env, DATABASE_URL: effectiveUrl },
      });
      console.log('✅ Neon PostgreSQL schema is in sync.');
      return;
    } catch {
      if (attempt === maxAttempts) {
        console.warn('⚠️ Could not push Prisma schema automatically; server will continue starting.');
        return;
      }
      await delay(2000);
    }
  }
}

async function bootstrap(): Promise<void> {
  if (!process.argv.includes('--prod')) {
    process.argv.push('--prod');
  }
  await runPrismaSchemaSync();
  await import('./index');
}

bootstrap().catch((err) => {
  console.error('❌ Docker startup failed:', err);
  process.exit(1);
});
