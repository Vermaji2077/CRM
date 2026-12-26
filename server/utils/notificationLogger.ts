import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { getDb, isDbConnected } from '../db/connection';
import { getOrgIds, getOrgWhere } from './activityLogger';
import { performanceCache } from './performanceCache';

const __dirname =
  typeof import.meta?.url === 'string'
    ? path.dirname(fileURLToPath(import.meta.url))
    : path.resolve(process.cwd(), 'server/utils');
const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

export type NotificationSeverity = 'high' | 'medium' | 'info';

export interface NotificationItem {
  id: string;
  organizationId: string;
  userId?: string | null;
  title: string;
  detail: string;
  meta: string;
  to: string;
  severity: NotificationSeverity;
  isRead: boolean;
  createdAt: string;
}

const DATA_DIR =
  process.env.NODE_ENV === 'test' || IS_SERVERLESS
    ? path.join(os.tmpdir(), 'inbox-crm-data')
    : path.resolve(__dirname, '../data');
const NOTIF_FALLBACK_FILE = path.join(DATA_DIR, 'notifications.json');

let memoryNotifStore: NotificationItem[] = loadFallbackNotifications();
let notifTableReadyPromise: Promise<boolean> | null = null;

function loadFallbackNotifications(): NotificationItem[] {
  try {
    if (fs.existsSync(NOTIF_FALLBACK_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(NOTIF_FALLBACK_FILE, 'utf-8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore parse errors
  }
  return [];
}

function persistFallbackNotifications(rows: NotificationItem[]): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    void fs.promises
      .writeFile(NOTIF_FALLBACK_FILE, JSON.stringify(rows.slice(0, 200), null, 2), 'utf-8')
      .catch(() => {});
  } catch {
    // Ignore disk write errors in read-only environments
  }
}

function isTableMissingError(err: any): boolean {
  const msg = String(err?.message || '').toLowerCase();
  return err?.code === 'P2021' || err?.code === '42P01' || msg.includes('does not exist');
}

async function createNotificationsTableIfMissing(): Promise<boolean> {
  if (!isDbConnected()) return false;
  if (!notifTableReadyPromise) {
    notifTableReadyPromise = (async () => {
      try {
        const prisma = getDb();
        await prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "notifications" (
            "id" TEXT NOT NULL,
            "organization_id" TEXT NOT NULL,
            "user_id" TEXT,
            "title" VARCHAR(180) NOT NULL,
            "detail" VARCHAR(350) NOT NULL,
            "meta" VARCHAR(120) NOT NULL,
            "to" VARCHAR(180) NOT NULL DEFAULT '/dashboard',
            "severity" VARCHAR(16) NOT NULL DEFAULT 'info',
            "is_read" BOOLEAN NOT NULL DEFAULT false,
            "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
          )
        `);
        await prisma.$executeRawUnsafe(`
          CREATE INDEX IF NOT EXISTS "notifications_org_read_idx"
          ON "notifications"("organization_id", "is_read", "created_at")
        `);
        return true;
      } catch {
        notifTableReadyPromise = null;
        return false;
      }
    })();
  }
  return notifTableReadyPromise;
}

function normalizeNotificationDeepLink(rawTo: string | undefined, title: string, detail?: string): string {
  const to = (rawTo || '/dashboard').trim() || '/dashboard';
  if (to.includes('?open=') || to.includes('&open=') || to.includes('?search=') || to.includes('&search=')) {
    return to;
  }
  if (to === '/tickets') {
    const code = `${title} ${detail || ''}`.match(/\b(TKT-\d+)\b/i);
    if (code) return `/tickets?open=${encodeURIComponent(code[1].toUpperCase())}`;
  }
  const clean = title
    .replace(
      /^(?:Active Deal|Overdue Deal|New Deal|Deal Won|Stage Updated|Deal Marked Lost|New Task|New Ticket|Ticket Escalated|Ticket Resolved|High-Intent Lead|New Lead Captured|Lead Converted|Workflow Executed|Campaign Launched|KB Published):?\s*/i,
      ''
    )
    .trim();
  if (clean && ['/deals', '/leads', '/tasks', '/contacts', '/companies', '/tickets', '/knowledge'].includes(to)) {
    return `${to}?search=${encodeURIComponent(clean)}`;
  }
  return to;
}

function mapNotificationRow(row: any): NotificationItem {
  const title = String(row.title || '');
  const detail = String(row.detail || '');
  return {
    id: row.id,
    organizationId: row.organizationId ?? row.organization_id,
    userId: (row.userId ?? row.user_id) ?? null,
    title,
    detail,
    meta: row.meta,
    to: normalizeNotificationDeepLink(row.to, title, detail),
    severity: (row.severity === 'high' || row.severity === 'medium' ? row.severity : 'info'),
    isRead: Boolean(row.isRead ?? row.is_read),
    createdAt:
      (row.createdAt ?? row.created_at) instanceof Date
        ? (row.createdAt ?? row.created_at).toISOString()
        : String(row.createdAt ?? row.created_at ?? new Date().toISOString()),
  };
}

const recentNotifDedupe = new Map<string, number>();
const NOTIF_DEDUPE_WINDOW_MS = 10_000;

export async function recordNotification(input: {
  organizationId?: string;
  userId?: string | null;
  title: string;
  detail: string;
  meta: string;
  to?: string;
  severity?: NotificationSeverity;
}): Promise<NotificationItem> {
  const organizationId = input.organizationId || 'org_inbox_01';
  const title = input.title.slice(0, 180);
  const detail = input.detail.slice(0, 350);
  const to = (input.to || '/dashboard').slice(0, 180);
  const dedupeKey = `${organizationId}|${title}|${detail}|${to}`;
  const now = Date.now();
  const prevAt = recentNotifDedupe.get(dedupeKey);
  if (prevAt !== undefined && now - prevAt < NOTIF_DEDUPE_WINDOW_MS) {
    const existing = memoryNotifStore.find(
      (n) =>
        n.organizationId === organizationId &&
        n.title === title &&
        n.detail === detail &&
        n.to === to
    );
    if (existing) return existing;
  }
  recentNotifDedupe.set(dedupeKey, now);
  if (recentNotifDedupe.size > 100) {
    for (const [k, ts] of recentNotifDedupe.entries()) {
      if (now - ts >= NOTIF_DEDUPE_WINDOW_MS) recentNotifDedupe.delete(k);
    }
  }

  const entry: NotificationItem = {
    id: `ntf_${now}_${Math.random().toString(36).slice(2, 7)}`,
    organizationId,
    userId: input.userId ?? null,
    title,
    detail,
    meta: input.meta.slice(0, 120),
    to,
    severity: input.severity || 'info',
    isRead: false,
    createdAt: new Date(now).toISOString(),
  };

  memoryNotifStore = [entry, ...memoryNotifStore].slice(0, 200);
  if (!isDbConnected()) {
    persistFallbackNotifications(memoryNotifStore);
  }

  if (isDbConnected()) {
    const insertNotif = async () => {
      const prisma = getDb();
      const delegate = (prisma as any).notification;
      if (delegate) {
        await delegate.create({
          data: {
            id: entry.id,
            organizationId: entry.organizationId,
            userId: entry.userId,
            title: entry.title,
            detail: entry.detail,
            meta: entry.meta,
            to: entry.to,
            severity: entry.severity,
            isRead: false,
          },
        });
      } else {
        await prisma.$executeRawUnsafe(
          `INSERT INTO "notifications" ("id", "organization_id", "user_id", "title", "detail", "meta", "to", "severity", "is_read")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, false)
           ON CONFLICT ("id") DO NOTHING`,
          entry.id,
          entry.organizationId,
          entry.userId,
          entry.title,
          entry.detail,
          entry.meta,
          entry.to,
          entry.severity
        );
      }
    };
    try {
      await insertNotif();
    } catch (err) {
      if (isTableMissingError(err) && (await createNotificationsTableIfMissing())) {
        await insertNotif().catch(() => {});
      }
    }
  }

  performanceCache.invalidateOrgPath(organizationId, '/api/notifications');
  performanceCache.invalidateOrgPath(organizationId, ':notifications:');
  return entry;
}

async function seedInitialWorkspaceNotifications(orgId: string): Promise<NotificationItem[]> {
  const orgWhere = getOrgWhere(orgId);
  const items: Array<{
    title: string;
    detail: string;
    meta: string;
    to: string;
    severity: NotificationSeverity;
  }> = [];

  if (isDbConnected()) {
    try {
      const prisma = getDb();
      const [deals, tasks, tickets] = await Promise.all([
        prisma.deal.findMany({
          where: { organizationId: orgWhere, stage: { notIn: ['Won', 'Lost'] } },
          select: { id: true, name: true, companyName: true, value: true, stage: true, probability: true },
          orderBy: { value: 'desc' },
          take: 2,
        }),
        prisma.task.findMany({
          where: { organizationId: orgWhere, status: { not: 'Completed' } },
          select: { id: true, title: true, relatedEntityName: true, assignedToName: true, dueDate: true, priority: true },
          orderBy: { dueDate: 'asc' },
          take: 2,
        }),
        prisma
          .$queryRawUnsafe<any[]>(
            `SELECT "id", "ticket_number", "subject", "priority", "sla_hours"
             FROM "support_tickets"
             WHERE "organization_id" = ANY($1::text[]) AND "status" NOT IN ('Resolved', 'Closed')
             ORDER BY "created_at" DESC
             LIMIT 1`,
            getOrgIds(orgId)
          )
          .catch(() => []),
      ]);

      for (const d of deals) {
        const lakhs = (Number(d.value || 0) / 100000).toFixed(1);
        items.push({
          title: `Active Deal: ${d.name}`,
          detail: `${d.companyName} • ₹${lakhs}L`,
          meta: `${d.stage} (${d.probability}%)`,
          to: `/deals?open=${encodeURIComponent(d.id)}`,
          severity: d.stage === 'Negotiation' ? 'high' : 'medium',
        });
      }

      for (const t of tasks) {
        items.push({
          title: t.title,
          detail: `${t.relatedEntityName || t.assignedToName} • Due ${String(t.dueDate).split('T')[0]}`,
          meta: `${t.priority} Priority Task`,
          to: `/tasks?open=${encodeURIComponent(t.id)}`,
          severity: t.priority === 'Urgent' || t.priority === 'High' ? 'medium' : 'info',
        });
      }

      for (const tk of tickets) {
        items.push({
          title: `Open Ticket ${tk.ticket_number || tk.ticketNumber}`,
          detail: `${tk.subject} (${tk.priority} • ${tk.sla_hours || tk.slaHours || 24}h SLA)`,
          meta: `${tk.priority} Support Alert`,
          to: `/tickets?open=${encodeURIComponent(tk.id)}`,
          severity: tk.priority === 'Urgent' || tk.priority === 'High' ? 'high' : 'medium',
        });
      }
    } catch {
      // Fallback to baseline notification below
    }
  }

  if (items.length === 0) {
    items.push({
      title: 'Workspace Notifications Active',
      detail: 'Pipeline moves, high-intent leads, and tasks sync to PostgreSQL.',
      meta: 'Inbox Sales CRM',
      to: '/dashboard',
      severity: 'info',
    });
  }

  const nowIso = new Date().toISOString();
  const baseTs = Date.now();
  const entries: NotificationItem[] = items.slice(0, 5).map((item, idx) => ({
    id: `ntf_${baseTs}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    organizationId: orgId,
    userId: null,
    title: item.title.slice(0, 180),
    detail: item.detail.slice(0, 350),
    meta: item.meta.slice(0, 120),
    to: (item.to || '/dashboard').slice(0, 180),
    severity: item.severity || 'info',
    isRead: false,
    createdAt: nowIso,
  }));

  memoryNotifStore = [...entries, ...memoryNotifStore].slice(0, 200);
  if (!isDbConnected()) {
    persistFallbackNotifications(memoryNotifStore);
    return entries;
  }

  const persistSeed = async () => {
    const prisma = getDb();
    const delegate = (prisma as any).notification;
    if (delegate) {
      await delegate.createMany({
        data: entries.map((e) => ({
          id: e.id,
          organizationId: e.organizationId,
          userId: e.userId,
          title: e.title,
          detail: e.detail,
          meta: e.meta,
          to: e.to,
          severity: e.severity,
          isRead: false,
        })),
        skipDuplicates: true,
      });
    } else {
      const valueClauses = entries
        .map(
          (_, idx) =>
            `($${idx * 8 + 1}, $${idx * 8 + 2}, $${idx * 8 + 3}, $${idx * 8 + 4}, $${idx * 8 + 5}, $${idx * 8 + 6}, $${idx * 8 + 7}, $${idx * 8 + 8}, false)`
        )
        .join(', ');
      const flatParams = entries.flatMap((e) => [
        e.id,
        e.organizationId,
        e.userId,
        e.title,
        e.detail,
        e.meta,
        e.to,
        e.severity,
      ]);
      await prisma.$executeRawUnsafe(
        `INSERT INTO "notifications" ("id", "organization_id", "user_id", "title", "detail", "meta", "to", "severity", "is_read")
         VALUES ${valueClauses}
         ON CONFLICT ("id") DO NOTHING`,
        ...flatParams
      );
    }
  };

  try {
    await persistSeed();
  } catch (err) {
    if (isTableMissingError(err) && (await createNotificationsTableIfMissing())) {
      await persistSeed().catch(() => {});
    }
  }
  return entries;
}

export async function getNotifications(options: {
  organizationId?: string;
  userId?: string;
  limit?: number;
}): Promise<NotificationItem[]> {
  const orgId = options.organizationId || 'org_inbox_01';
  const orgIds = new Set(getOrgIds(orgId));
  const limit = options.limit ?? 25;
  const cacheKey = `ctx:${orgId}:notifications:${options.userId || 'all'}:${limit}`;
  const cachedNotifs = performanceCache.get<NotificationItem[]>(cacheKey);
  if (cachedNotifs) {
    return cachedNotifs;
  }

  if (isDbConnected()) {
    const runFetch = async (): Promise<NotificationItem[]> => {
      const prisma = getDb();
      const delegate = (prisma as any).notification;
      if (delegate) {
        const orgWhere = getOrgWhere(orgId);
        const rows = await delegate.findMany({
          where: {
            organizationId: orgWhere,
            ...(options.userId ? { OR: [{ userId: null }, { userId: options.userId }] } : {}),
          },
          orderBy: { createdAt: 'desc' },
          take: limit,
        });

        if (rows.length === 0) {
          const seeded = await seedInitialWorkspaceNotifications(orgId);
          return seeded.slice(0, limit);
        }

        return rows.map(mapNotificationRow);
      }

      const orgList = Array.from(orgIds);
      const rows = await prisma.$queryRawUnsafe<any[]>(
        `SELECT * FROM "notifications"
         WHERE "organization_id" = ANY($1::text[])
           AND ($2::text IS NULL OR "user_id" IS NULL OR "user_id" = $2)
         ORDER BY "created_at" DESC
         LIMIT $3`,
        orgList,
        options.userId ?? null,
        limit
      );
      if (rows.length === 0) {
        const seeded = await seedInitialWorkspaceNotifications(orgId);
        return seeded.slice(0, limit);
      }
      return rows.map(mapNotificationRow);
    };

    try {
      const result = await runFetch();
      performanceCache.set(cacheKey, result, 300_000);
      return result;
    } catch (err) {
      if (isTableMissingError(err) && (await createNotificationsTableIfMissing())) {
        try {
          const result = await runFetch();
          performanceCache.set(cacheKey, result, 300_000);
          return result;
        } catch {
          // Fall back to in-memory store
        }
      }
    }
  }

  let local = memoryNotifStore.filter(
    (n) =>
      orgIds.has(n.organizationId) &&
      (!options.userId || !n.userId || n.userId === options.userId)
  );
  if (local.length === 0) {
    await seedInitialWorkspaceNotifications(orgId);
    local = memoryNotifStore.filter(
      (n) =>
        orgIds.has(n.organizationId) &&
        (!options.userId || !n.userId || n.userId === options.userId)
    );
  }
  return local.slice(0, limit);
}

export async function markNotificationRead(id: string, organizationId?: string): Promise<boolean> {
  const orgId = organizationId || 'org_inbox_01';
  const orgIds = new Set(getOrgIds(orgId));

  memoryNotifStore = memoryNotifStore.map((n) =>
    n.id === id && orgIds.has(n.organizationId) ? { ...n, isRead: true } : n
  );
  persistFallbackNotifications(memoryNotifStore);
  performanceCache.invalidateOrgPath(orgId, '/api/notifications');
  performanceCache.invalidateOrgPath(orgId, ':notifications:');

  if (isDbConnected()) {
    try {
      const prisma = getDb();
      const delegate = (prisma as any).notification;
      if (delegate) {
        const result = await delegate.updateMany({
          where: { id, organizationId: getOrgWhere(orgId) },
          data: { isRead: true },
        });
        return result.count > 0;
      }
      const updated = await prisma.$executeRawUnsafe(
        `UPDATE "notifications" SET "is_read" = true WHERE "id" = $1 AND "organization_id" = ANY($2::text[])`,
        id,
        Array.from(orgIds)
      );
      return updated > 0;
    } catch {
      // Local fallback already updated
    }
  }
  return true;
}

export async function markAllNotificationsRead(organizationId?: string, userId?: string): Promise<void> {
  const orgId = organizationId || 'org_inbox_01';
  const orgIds = new Set(getOrgIds(orgId));

  memoryNotifStore = memoryNotifStore.map((n) =>
    orgIds.has(n.organizationId) && (!userId || !n.userId || n.userId === userId)
      ? { ...n, isRead: true }
      : n
  );
  persistFallbackNotifications(memoryNotifStore);
  performanceCache.invalidateOrgPath(orgId, '/api/notifications');
  performanceCache.invalidateOrgPath(orgId, ':notifications:');

  if (isDbConnected()) {
    try {
      const prisma = getDb();
      const delegate = (prisma as any).notification;
      if (delegate) {
        await delegate.updateMany({
          where: {
            organizationId: getOrgWhere(orgId),
            isRead: false,
            ...(userId ? { OR: [{ userId: null }, { userId }] } : {}),
          },
          data: { isRead: true },
        });
      } else {
        await prisma.$executeRawUnsafe(
          `UPDATE "notifications"
           SET "is_read" = true
           WHERE "organization_id" = ANY($1::text[])
             AND "is_read" = false
             AND ($2::text IS NULL OR "user_id" IS NULL OR "user_id" = $2)`,
          Array.from(orgIds),
          userId ?? null
        );
      }
    } catch {
      // Local fallback already updated
    }
  }
}

export async function deleteNotification(id: string, organizationId?: string): Promise<void> {
  const orgId = organizationId || 'org_inbox_01';
  const orgIds = new Set(getOrgIds(orgId));

  memoryNotifStore = memoryNotifStore.filter((n) => !(n.id === id && orgIds.has(n.organizationId)));
  persistFallbackNotifications(memoryNotifStore);
  performanceCache.invalidateOrgPath(orgId, '/api/notifications');
  performanceCache.invalidateOrgPath(orgId, ':notifications:');

  if (isDbConnected()) {
    try {
      const prisma = getDb();
      const delegate = (prisma as any).notification;
      if (delegate) {
        await delegate.deleteMany({
          where: { id, organizationId: getOrgWhere(orgId) },
        });
      } else {
        await prisma.$executeRawUnsafe(
          `DELETE FROM "notifications" WHERE "id" = $1 AND "organization_id" = ANY($2::text[])`,
          id,
          Array.from(orgIds)
        );
      }
    } catch {
      // Ignore error
    }
  }
}
