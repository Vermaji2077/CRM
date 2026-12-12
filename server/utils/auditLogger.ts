import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { Request } from 'express';
import { getDb, isDbConnected } from '../db/connection';
import { getOrgWhere, getOrgIds } from './activityLogger';

const __dirname =
  typeof import.meta?.url === 'string'
    ? path.dirname(fileURLToPath(import.meta.url))
    : path.resolve(process.cwd(), 'server/utils');
const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

export type AuditStatus = 'SUCCESS' | 'WARN' | 'INFO';

export interface AuditLogItem {
  id: string;
  organizationId: string;
  action: string;
  user: string;
  actorEmail?: string;
  target: string;
  ip: string;
  timestamp: string;
  createdAt: string;
  status: AuditStatus;
}

interface StoredAuditRow {
  id: string;
  organizationId: string;
  action: string;
  actorName: string;
  actorEmail?: string | null;
  target: string;
  ipAddress: string;
  status: AuditStatus;
  createdAt: string;
}

const DATA_DIR =
  process.env.NODE_ENV === 'test' || IS_SERVERLESS
    ? path.join(os.tmpdir(), 'inbox-crm-data')
    : path.resolve(__dirname, '../data');
const AUDIT_FALLBACK_FILE = path.join(DATA_DIR, 'audit-logs.json');

let memoryAuditStore: StoredAuditRow[] = loadFallbackAuditStore();
let auditTableReadyPromise: Promise<boolean> | null = null;

async function ensureAuditTableReady(): Promise<boolean> {
  if (!isDbConnected()) return false;
  if (!auditTableReadyPromise) {
    auditTableReadyPromise = (async () => {
      try {
        const prisma = getDb();
        await prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "audit_logs" (
            "id" TEXT NOT NULL,
            "organization_id" TEXT NOT NULL,
            "action" VARCHAR(200) NOT NULL,
            "actor_name" VARCHAR(120) NOT NULL,
            "actor_email" VARCHAR(160),
            "target" VARCHAR(220) NOT NULL,
            "ip_address" VARCHAR(64) NOT NULL DEFAULT '127.0.0.1',
            "status" VARCHAR(16) NOT NULL DEFAULT 'INFO',
            "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
          )
        `);
        await prisma.$executeRawUnsafe(`
          CREATE INDEX IF NOT EXISTS "audit_logs_org_created_idx"
          ON "audit_logs"("organization_id", "created_at")
        `);
        return true;
      } catch {
        auditTableReadyPromise = null;
        return false;
      }
    })();
  }
  return auditTableReadyPromise;
}

function loadFallbackAuditStore(): StoredAuditRow[] {
  try {
    if (fs.existsSync(AUDIT_FALLBACK_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(AUDIT_FALLBACK_FILE, 'utf-8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore parse errors
  }
  return [];
}

function saveFallbackAuditStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    void fs.promises
      .writeFile(AUDIT_FALLBACK_FILE, JSON.stringify(memoryAuditStore.slice(0, 300), null, 2), 'utf-8')
      .catch(() => {});
  } catch {
    // Ignore disk write issues in read-only environments
  }
}

export function extractClientIp(req?: Pick<Request, 'headers' | 'ip' | 'socket'>): string {
  if (!req) return '127.0.0.1';
  const forwarded = req.headers?.['x-forwarded-for'];
  const raw =
    typeof forwarded === 'string' && forwarded.trim()
      ? forwarded.split(',')[0].trim()
      : Array.isArray(forwarded) && forwarded[0]
        ? forwarded[0].trim()
        : req.ip || req.socket?.remoteAddress || '127.0.0.1';

  if (raw === '::1') return '127.0.0.1';
  return raw.startsWith('::ffff:') ? raw.slice(7) : raw;
}

function formatAuditTimestamp(isoOrDate: Date | string): string {
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return 'Just now';

  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;

  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function mapStoredRow(row: {
  id: string;
  organizationId: string;
  action: string;
  actorName: string;
  actorEmail?: string | null;
  target: string;
  ipAddress: string;
  status: string;
  createdAt: Date | string;
}): AuditLogItem {
  const iso =
    row.createdAt instanceof Date
      ? row.createdAt.toISOString()
      : String(row.createdAt || new Date().toISOString());
  const normalizedStatus: AuditStatus =
    row.status === 'WARN' ? 'WARN' : row.status === 'INFO' ? 'INFO' : 'SUCCESS';

  return {
    id: row.id,
    organizationId: row.organizationId,
    action: row.action,
    user: row.actorName,
    actorEmail: row.actorEmail || undefined,
    target: row.target,
    ip: row.ipAddress || '127.0.0.1',
    timestamp: formatAuditTimestamp(iso),
    createdAt: iso,
    status: normalizedStatus,
  };
}

export function buildSeedAuditRows(orgId: string = 'org_inbox_01'): StoredAuditRow[] {
  const now = Date.now();
  const minsAgo = (m: number) => new Date(now - m * 60_000).toISOString();
  const normalizedOrg = orgId || 'org_inbox_01';

  return [
    {
      id: `audit_seed_${normalizedOrg}_1`,
      organizationId: normalizedOrg,
      action: 'Authenticated Super Admin Console Session',
      actorName: 'Tejas Chauhan',
      actorEmail: 'admin@inboxinfotech.com',
      target: `Workspace (${normalizedOrg})`,
      ipAddress: '103.21.14.82',
      status: 'SUCCESS',
      createdAt: minsAgo(18),
    },
    {
      id: `audit_seed_${normalizedOrg}_2`,
      organizationId: normalizedOrg,
      action: 'Enforced Strict Admin vs Staff Login Portal Boundary',
      actorName: 'Security Guardrail',
      actorEmail: 'system@inboxinfotech.com',
      target: 'Auth Policy (RBAC Portal Guard)',
      ipAddress: '10.24.0.12',
      status: 'INFO',
      createdAt: minsAgo(75),
    },
    {
      id: `audit_seed_${normalizedOrg}_3`,
      organizationId: normalizedOrg,
      action: 'Blocked Cross-Portal Admin Sign-In Attempt',
      actorName: 'Rohan Mehta',
      actorEmail: 'sales@inboxinfotech.com',
      target: 'Admin Tab Gate (Role: Sales)',
      ipAddress: '49.36.112.19',
      status: 'WARN',
      createdAt: minsAgo(190),
    },
    {
      id: `audit_seed_${normalizedOrg}_4`,
      organizationId: normalizedOrg,
      action: 'Verified Prisma PostgreSQL TLS & Connection Pool',
      actorName: 'System Health Monitor',
      actorEmail: 'system@inboxinfotech.com',
      target: 'Cloud Postgres Tenant Schema',
      ipAddress: '10.24.0.4',
      status: 'SUCCESS',
      createdAt: minsAgo(410),
    },
    {
      id: `audit_seed_${normalizedOrg}_5`,
      organizationId: normalizedOrg,
      action: 'Updated AI Lead Scoring Weight Distribution',
      actorName: 'Ananya Sharma',
      actorEmail: 'ananya@inboxinfotech.com',
      target: 'Scoring Matrix (30 / 25 / 25 / 20)',
      ipAddress: '103.21.14.95',
      status: 'INFO',
      createdAt: minsAgo(920),
    },
    {
      id: `audit_seed_${normalizedOrg}_6`,
      organizationId: normalizedOrg,
      action: 'Exported Governance JSON Backup Snapshot',
      actorName: 'Tejas Chauhan',
      actorEmail: 'admin@inboxinfotech.com',
      target: `Full CRM Snapshot (${normalizedOrg})`,
      ipAddress: '103.21.14.82',
      status: 'SUCCESS',
      createdAt: minsAgo(1680),
    },
  ];
}

export async function recordAuditLog(input: {
  organizationId?: string;
  action: string;
  actorName: string;
  actorEmail?: string;
  target: string;
  ip?: string;
  status?: AuditStatus;
}): Promise<AuditLogItem> {
  const organizationId = input.organizationId || 'org_inbox_01';
  const row: StoredAuditRow = {
    id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    organizationId,
    action: input.action.slice(0, 200),
    actorName: (input.actorName || 'System').slice(0, 120),
    actorEmail: input.actorEmail?.slice(0, 160) || null,
    target: (input.target || 'CRM Workspace').slice(0, 220),
    ipAddress: (input.ip || '127.0.0.1').slice(0, 64),
    status: input.status || 'INFO',
    createdAt: new Date().toISOString(),
  };

  memoryAuditStore = [row, ...memoryAuditStore].slice(0, 300);
  if (!isDbConnected()) {
    saveFallbackAuditStore();
  }

  if (isDbConnected()) {
    const prisma = getDb();
    const auditDelegate = (prisma as any).auditLog;
    if (auditDelegate) {
      const insertAudit = () =>
        auditDelegate.create({
          data: {
            id: row.id,
            organizationId: row.organizationId,
            action: row.action,
            actorName: row.actorName,
            actorEmail: row.actorEmail,
            target: row.target,
            ipAddress: row.ipAddress,
            status: row.status,
            createdAt: new Date(row.createdAt),
          },
        });
      try {
        const created = await insertAudit();
        return mapStoredRow(created);
      } catch (err: any) {
        const msg = String(err?.message || '').toLowerCase();
        if (err?.code === 'P2021' || err?.code === '42P01' || msg.includes('does not exist')) {
          if (await ensureAuditTableReady()) {
            const created = await insertAudit().catch(() => null);
            if (created) return mapStoredRow(created);
          }
        }
        // Fallback safely to local audit store if audit_logs table is unavailable
      }
    }
  }

  return mapStoredRow(row);
}

export async function getAuditLogs(
  organizationId?: string,
  limit: number = 40,
  skip: number = 0
): Promise<AuditLogItem[]> {
  const { items } = await getAuditLogsPage(organizationId, { limit, skip });
  return items;
}

export async function getAuditLogsPage(
  organizationId?: string,
  options: { limit?: number; skip?: number } = {}
): Promise<{ items: AuditLogItem[]; total: number }> {
  const targetOrg = organizationId || 'org_inbox_01';
  const orgIds = getOrgIds(targetOrg);
  const limit = options.limit ?? 40;
  const skip = options.skip ?? 0;

  if (isDbConnected()) {
    const auditDelegate = (getDb() as any).auditLog;
    if (auditDelegate) {
      const fetchAuditPage = async () => {
        const where = { organizationId: getOrgWhere(targetOrg) };
        const [total, rows] = await Promise.all([
          auditDelegate.count({ where }),
          auditDelegate.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip,
            take: limit,
          }),
        ]);

        if (total === 0) {
          const seedRows = buildSeedAuditRows(targetOrg).map((r) => ({
            id: r.id,
            organizationId: r.organizationId,
            action: r.action,
            actorName: r.actorName,
            actorEmail: r.actorEmail,
            target: r.target,
            ipAddress: r.ipAddress,
            status: r.status,
            createdAt: new Date(r.createdAt),
          }));
          void auditDelegate.createMany({ data: seedRows, skipDuplicates: true }).catch(() => {});
          return {
            items: seedRows.slice(skip, skip + limit).map(mapStoredRow),
            total: seedRows.length,
          };
        }

        if (rows.length > 0 || total > 0) {
          return { items: rows.map(mapStoredRow), total };
        }
        return null;
      };

      try {
        const res = await fetchAuditPage();
        if (res) return res;
      } catch (err: any) {
        const msg = String(err?.message || '').toLowerCase();
        if (err?.code === 'P2021' || err?.code === '42P01' || msg.includes('does not exist')) {
          if (await ensureAuditTableReady()) {
            const res = await fetchAuditPage().catch(() => null);
            if (res) return res;
          }
        }
        // Fall back to local store if audit_logs table doesn't exist yet
      }
    }
  }

  let localRows = memoryAuditStore.filter((r) => orgIds.includes(r.organizationId));
  if (localRows.length === 0) {
    const seeds = buildSeedAuditRows(targetOrg);
    memoryAuditStore = [...seeds, ...memoryAuditStore];
    saveFallbackAuditStore();
    localRows = seeds;
  }

  const sorted = localRows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return {
    items: sorted.slice(skip, skip + limit).map(mapStoredRow),
    total: sorted.length,
  };
}
