import { execSync } from 'child_process';
import { closeDatabase, connectDatabase, getDb } from './db/connection';
import { seedDatabase } from './db/seed';

/**
 * Vercel build-time database bootstrapper:
 * - On a brand-new empty PostgreSQL database (no `users` table yet), pushes the Prisma schema first.
 * - Avoids running `prisma db push` unconditionally on already-initialized databases so raw-SQL enterprise
 *   tables (`support_tickets`, `knowledge_articles`, `enterprise_seed_state`, etc.) are never dropped.
 * - Runs non-destructive `seedDatabase(false)` to populate fresh databases and ensure enterprise tables/seeds.
 */
async function main() {
  if (!process.env.DATABASE_URL?.trim()) {
    console.log('ℹ️  [Vercel DB Sync] DATABASE_URL is not set; skipping build-time schema push and seed.');
    process.exit(0);
  }

  console.log('🔄 [Vercel DB Sync] Connecting to PostgreSQL...');
  const connected = await connectDatabase();
  if (!connected) {
    console.error('❌ [Vercel DB Sync] PostgreSQL is unreachable. Check DATABASE_URL.');
    process.exit(1);
  }

  try {
    const prisma = getDb();
    const tableCheck = await prisma.$queryRawUnsafe<Array<{ users_table: string | null }>>(
      `SELECT to_regclass('public.users')::text AS users_table`
    );
    const hasUsersTable = Boolean(tableCheck[0]?.users_table);

    if (!hasUsersTable) {
      console.log('🧱 [Vercel DB Sync] Fresh database detected (no users table). Pushing Prisma schema...');
      await closeDatabase();
      const pushEnv = {
        ...process.env,
        DATABASE_URL: process.env.DIRECT_URL?.trim() || process.env.DATABASE_URL,
      };
      execSync('npx prisma db push --skip-generate', {
        stdio: 'inherit',
        env: pushEnv,
      });
      const reconnected = await connectDatabase();
      if (!reconnected) {
        throw new Error('Failed to reconnect to PostgreSQL after prisma db push.');
      }
    } else {
      console.log('✓ [Vercel DB Sync] Existing Prisma schema detected; skipping destructive db push.');
    }

    console.log('🌱 [Vercel DB Sync] Running non-destructive seed...');
    await seedDatabase(false);
    await closeDatabase();
    console.log('✅ [Vercel DB Sync] Complete.');
    process.exit(0);
  } catch (err) {
    console.error('❌ [Vercel DB Sync] Failed:', err);
    await closeDatabase().catch(() => {});
    process.exit(1);
  }
}

main();
