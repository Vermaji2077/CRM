import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { Request } from 'express';
import { config, isSuperAdminEmail, resolveEffectiveRole } from '../config';
import { getDb, getDatabaseName, isDbConnected, safeUserSelect } from '../db/connection';
import { Role, usersDb } from '../db/usersDb';
import { hashPassword } from '../utils/passwordHash';
import { AppError } from '../utils/httpHelpers';
import { performanceCache } from '../utils/performanceCache';
import { extractClientIp, recordAuditLog } from '../utils/auditLogger';
import { recordNotification } from '../utils/notificationLogger';

const __dirname =
  typeof import.meta?.url === 'string'
    ? path.dirname(fileURLToPath(import.meta.url))
    : path.resolve(process.cwd(), 'server/services');
const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
const DATA_DIR =
  process.env.NODE_ENV === 'test' || IS_SERVERLESS
    ? path.join(os.tmpdir(), 'inbox-crm-data')
    : path.resolve(__dirname, '../data');
const REQUESTS_FALLBACK_FILE = path.join(DATA_DIR, 'registration-requests.json');

export type RegistrationRequestStatus = 'Pending' | 'Approved' | 'Rejected';

interface StoredRegistrationRequest {
  id: string;
  organizationId: string;
  name: string;
  email: string;
  passwordHash: string;
  requestedDepartment?: string | null;
  phone?: string | null;
  status: RegistrationRequestStatus;
  assignedRole?: Role | null;
  reviewedByUserId?: string | null;
  reviewedByName?: string | null;
  reviewNote?: string | null;
  createdAt: string;
  reviewedAt?: string | null;
}

export type SafeRegistrationRequest = Omit<StoredRegistrationRequest, 'passwordHash'>;

let tableReadyPromise: Promise<boolean> | null = null;
let fallbackLoaded = false;
let memoryRequests: StoredRegistrationRequest[] = [];

function toSafeRequest(row: StoredRegistrationRequest): SafeRegistrationRequest {
  const { passwordHash: _omit, ...safe } = row;
  return safe;
}

function loadFallbackRequests(): StoredRegistrationRequest[] {
  if (!fallbackLoaded) {
    fallbackLoaded = true;
    try {
      if (fs.existsSync(REQUESTS_FALLBACK_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(REQUESTS_FALLBACK_FILE, 'utf-8'));
        if (Array.isArray(parsed)) {
          memoryRequests = parsed;
        }
      }
    } catch {
      memoryRequests = [];
    }
  }
  return memoryRequests;
}

function saveFallbackRequests(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(REQUESTS_FALLBACK_FILE, JSON.stringify(memoryRequests.slice(0, 500), null, 2), 'utf-8');
  } catch {
    // Non-fatal in read-only runtimes
  }
}

async function ensureRegistrationRequestsTableReady(): Promise<boolean> {
  if (!isDbConnected()) return false;
  if (!tableReadyPromise) {
    tableReadyPromise = (async () => {
      try {
        await getDb().$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "registration_requests" (
            "id" TEXT NOT NULL,
            "organization_id" TEXT NOT NULL,
            "name" VARCHAR(100) NOT NULL,
            "email" VARCHAR(180) NOT NULL,
            "password_hash" TEXT NOT NULL,
            "requested_department" VARCHAR(100) DEFAULT 'Sales',
            "phone" VARCHAR(40),
            "status" VARCHAR(20) NOT NULL DEFAULT 'Pending',
            "assigned_role" VARCHAR(60),
            "reviewed_by_user_id" TEXT,
            "reviewed_by_name" VARCHAR(120),
            "review_note" VARCHAR(300),
            "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "reviewed_at" TIMESTAMPTZ(6),
            CONSTRAINT "registration_requests_pkey" PRIMARY KEY ("id")
          )
        `);
        await getDb().$executeRawUnsafe(`
          CREATE INDEX IF NOT EXISTS "registration_requests_status_created_idx"
          ON "registration_requests" ("status", "created_at")
        `);
        await getDb().$executeRawUnsafe(`
          CREATE INDEX IF NOT EXISTS "registration_requests_email_status_idx"
          ON "registration_requests" ("email", "status")
        `);
        await getDb().$executeRawUnsafe(`
          CREATE INDEX IF NOT EXISTS "registration_requests_org_status_idx"
          ON "registration_requests" ("organization_id", "status")
        `);
        return true;
      } catch {
        tableReadyPromise = null;
        return false;
      }
    })();
  }
  return tableReadyPromise;
}

function mapDbRow(raw: Record<string, any>): StoredRegistrationRequest {
  return {
    id: String(raw.id),
    organizationId: String(raw.organization_id),
    name: String(raw.name),
    email: String(raw.email).toLowerCase(),
    passwordHash: String(raw.password_hash),
    requestedDepartment: raw.requested_department ?? 'Sales',
    phone: raw.phone ?? '',
    status: (raw.status as RegistrationRequestStatus) || 'Pending',
    assignedRole: (raw.assigned_role as Role | null) ?? null,
    reviewedByUserId: raw.reviewed_by_user_id ?? null,
    reviewedByName: raw.reviewed_by_name ?? null,
    reviewNote: raw.review_note ?? null,
    createdAt: raw.created_at ? new Date(raw.created_at).toISOString() : new Date().toISOString(),
    reviewedAt: raw.reviewed_at ? new Date(raw.reviewed_at).toISOString() : null,
  };
}

export async function submitRegistrationRequest(
  req: Request,
  input: {
    name: string;
    email: string;
    password: string;
    department?: string;
    phone?: string;
    organizationId: string;
  }
): Promise<SafeRegistrationRequest> {
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanName = input.name.trim();
  const orgId = input.organizationId || 'org_inbox_01';

  // Reject duplicate pending requests for the same email
  if (isDbConnected() && (await ensureRegistrationRequestsTableReady())) {
    const existingPending = await getDb().$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT "id" FROM "registration_requests"
       WHERE LOWER("email") = LOWER($1) AND "status" = 'Pending'
       LIMIT 1`,
      cleanEmail
    );
    if (existingPending.length > 0) {
      throw new AppError(
        409,
        'A registration request for this email is already pending Super Admin approval.'
      );
    }
  } else {
    const fallback = loadFallbackRequests();
    if (fallback.some((r) => r.email === cleanEmail && r.status === 'Pending')) {
      throw new AppError(
        409,
        'A registration request for this email is already pending Super Admin approval.'
      );
    }
  }

  const passwordHash = await hashPassword(input.password);
  const nowIso = new Date().toISOString();
  const requestId = `regreq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const record: StoredRegistrationRequest = {
    id: requestId,
    organizationId: orgId,
    name: cleanName,
    email: cleanEmail,
    passwordHash,
    requestedDepartment: input.department?.trim() || 'Sales',
    phone: input.phone?.trim() || '',
    status: 'Pending',
    assignedRole: null,
    reviewedByUserId: null,
    reviewedByName: null,
    reviewNote: null,
    createdAt: nowIso,
    reviewedAt: null,
  };

  if (isDbConnected() && (await ensureRegistrationRequestsTableReady())) {
    await getDb().$executeRawUnsafe(
      `INSERT INTO "registration_requests" (
        "id", "organization_id", "name", "email", "password_hash",
        "requested_department", "phone", "status", "created_at"
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'Pending', $8::timestamptz)`,
      record.id,
      record.organizationId,
      record.name,
      record.email,
      record.passwordHash,
      record.requestedDepartment,
      record.phone,
      record.createdAt
    );
  } else {
    const fallback = loadFallbackRequests();
    fallback.unshift(record);
    saveFallbackRequests();
  }

  void recordAuditLog({
    organizationId: orgId,
    action: 'Registration Request Submitted',
    actorName: cleanName,
    actorEmail: cleanEmail,
    target: `${cleanEmail} (Pending Super Admin approval)`,
    ip: extractClientIp(req),
    status: 'INFO',
  });

  // Notify Super Admin user(s) privately via the top-bar Notifications bell
  try {
    let superAdmins: Array<{ id: string; email: string }> = [];
    if (isDbConnected()) {
      const configuredEmails = config.superAdminEmails;
      superAdmins = await getDb().user.findMany({
        where: {
          status: 'Active',
          OR: [
            { role: 'Super Admin' },
            ...(configuredEmails.length > 0 ? [{ email: { in: configuredEmails } }] : []),
          ],
        },
        select: { id: true, email: true },
      });
    } else {
      superAdmins = usersDb
        .list()
        .filter((u) => u.status === 'Active' && (u.role === 'Super Admin' || isSuperAdminEmail(u.email)))
        .map((u) => ({ id: u.id, email: u.email }));
    }

    const uniqueSuperAdminIds = Array.from(new Set(superAdmins.map((u) => u.id)));
    for (const superAdminId of uniqueSuperAdminIds) {
      await recordNotification({
        organizationId: orgId,
        userId: superAdminId,
        title: `New Registration Request: ${cleanName}`,
        detail: `${cleanEmail} (${record.requestedDepartment || 'Sales'}) requested access to ${orgId}.`,
        meta: 'Approval Needed',
        to: '/admin',
        severity: 'high',
      });
    }
  } catch {
    // Non-fatal: request itself is already persisted
  }

  return toSafeRequest(record);
}

export async function listRegistrationRequests(
  statusFilter?: RegistrationRequestStatus
): Promise<SafeRegistrationRequest[]> {
  if (isDbConnected() && (await ensureRegistrationRequestsTableReady())) {
    const rows = statusFilter
      ? await getDb().$queryRawUnsafe<Array<Record<string, any>>>(
          `SELECT * FROM "registration_requests"
           WHERE "status" = $1
           ORDER BY "created_at" DESC
           LIMIT 200`,
          statusFilter
        )
      : await getDb().$queryRawUnsafe<Array<Record<string, any>>>(
          `SELECT * FROM "registration_requests"
           ORDER BY CASE WHEN "status" = 'Pending' THEN 0 ELSE 1 END, "created_at" DESC
           LIMIT 200`
        );
    return rows.map((r) => toSafeRequest(mapDbRow(r)));
  }

  const fallback = loadFallbackRequests();
  const filtered = statusFilter ? fallback.filter((r) => r.status === statusFilter) : fallback;
  return [...filtered]
    .sort((a, b) => {
      if (a.status === 'Pending' && b.status !== 'Pending') return -1;
      if (a.status !== 'Pending' && b.status === 'Pending') return 1;
      return b.createdAt.localeCompare(a.createdAt);
    })
    .map(toSafeRequest);
}

export async function countPendingRegistrationRequests(): Promise<number> {
  if (isDbConnected() && (await ensureRegistrationRequestsTableReady())) {
    const rows = await getDb().$queryRawUnsafe<Array<{ cnt: bigint | number | string }>>(
      `SELECT COUNT(*)::int AS cnt FROM "registration_requests" WHERE "status" = 'Pending'`
    );
    return Number(rows[0]?.cnt || 0);
  }
  return loadFallbackRequests().filter((r) => r.status === 'Pending').length;
}

async function findStoredRequestById(id: string): Promise<StoredRegistrationRequest | null> {
  if (isDbConnected() && (await ensureRegistrationRequestsTableReady())) {
    const rows = await getDb().$queryRawUnsafe<Array<Record<string, any>>>(
      `SELECT * FROM "registration_requests" WHERE "id" = $1 LIMIT 1`,
      id
    );
    return rows[0] ? mapDbRow(rows[0]) : null;
  }
  return loadFallbackRequests().find((r) => r.id === id) || null;
}

export async function approveRegistrationRequest(
  req: Request,
  actor: { id?: string; name?: string; email?: string; role?: string },
  requestId: string,
  options: { role?: Role; organizationId?: string; note?: string }
): Promise<{ request: SafeRegistrationRequest; user: any }> {
  const stored = await findStoredRequestById(requestId);
  if (!stored) {
    throw new AppError(404, 'Registration request not found.');
  }
  if (stored.status !== 'Pending') {
    throw new AppError(409, `This request has already been ${stored.status.toLowerCase()}.`);
  }

  const targetOrgId = options.organizationId?.trim() || stored.organizationId || 'org_inbox_01';
  const requestedRole = options.role || 'Sales';
  const assignedRole = resolveEffectiveRole(stored.email, requestedRole) as Role;
  const userId = `usr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  // Ensure no user account already exists with this email
  let existingUser: any = usersDb.findByEmail(stored.email);
  if (!existingUser && isDbConnected()) {
    existingUser = await getDb().user.findFirst({
      where: { email: { equals: stored.email, mode: 'insensitive' } },
      select: { id: true },
    });
  }
  if (existingUser) {
    throw new AppError(409, `An account with email "${stored.email}" already exists.`);
  }

  let createdSafeUser: any = null;
  if (isDbConnected()) {
    try {
      const dbUser = await getDb().user.create({
        data: {
          id: userId,
          organizationId: targetOrgId,
          name: stored.name,
          email: stored.email,
          passwordHash: stored.passwordHash,
          role: assignedRole,
          department: stored.requestedDepartment || 'Sales',
          phone: stored.phone || '',
          status: 'Active',
        },
        select: safeUserSelect,
      });
      createdSafeUser = dbUser;
      performanceCache.set(
        `auth:user:email:${stored.email}`,
        { ...dbUser, passwordHash: stored.passwordHash },
        60_000
      );
      performanceCache.set(`auth:user:id:${dbUser.id}`, dbUser, 60_000);
      console.log(
        `✅ [Prisma + PostgreSQL] Approved registration request: ${stored.email} (${assignedRole}) in "${getDatabaseName()}"`
      );
    } catch (dbErr: any) {
      if (dbErr?.code === 'P2002') {
        throw new AppError(409, `An account with email "${stored.email}" already exists.`);
      }
      throw dbErr;
    }
  } else {
    const fallbackUser = usersDb.create({
      id: userId,
      name: stored.name,
      email: stored.email,
      passwordHash: stored.passwordHash,
      role: assignedRole,
      department: stored.requestedDepartment || 'Sales',
      phone: stored.phone || '',
      organizationId: targetOrgId,
    });
    createdSafeUser = usersDb.toSafeUser(fallbackUser);
    performanceCache.set(`auth:user:email:${stored.email}`, fallbackUser, 60_000);
    performanceCache.set(`auth:user:id:${fallbackUser.id}`, createdSafeUser, 60_000);
  }

  const reviewedAtIso = new Date().toISOString();
  const updatedStored: StoredRegistrationRequest = {
    ...stored,
    organizationId: targetOrgId,
    status: 'Approved',
    assignedRole,
    reviewedByUserId: actor.id || null,
    reviewedByName: actor.name || 'Super Admin',
    reviewNote: options.note?.trim() || null,
    reviewedAt: reviewedAtIso,
  };

  if (isDbConnected() && (await ensureRegistrationRequestsTableReady())) {
    await getDb().$executeRawUnsafe(
      `UPDATE "registration_requests"
       SET "status" = 'Approved',
           "organization_id" = $2,
           "assigned_role" = $3,
           "reviewed_by_user_id" = $4,
           "reviewed_by_name" = $5,
           "review_note" = $6,
           "reviewed_at" = $7::timestamptz
       WHERE "id" = $1`,
      stored.id,
      targetOrgId,
      assignedRole,
      updatedStored.reviewedByUserId,
      updatedStored.reviewedByName,
      updatedStored.reviewNote,
      reviewedAtIso
    );
  } else {
    const fallback = loadFallbackRequests();
    const idx = fallback.findIndex((r) => r.id === stored.id);
    if (idx !== -1) fallback[idx] = updatedStored;
    saveFallbackRequests();
  }

  performanceCache.invalidatePrefix('http:auth:');
  performanceCache.invalidateOrg(targetOrgId);

  void recordAuditLog({
    organizationId: targetOrgId,
    action: 'Approved Registration Request',
    actorName: actor.name || 'Super Admin',
    actorEmail: actor.email,
    target: `${stored.email} → ${assignedRole}`,
    ip: extractClientIp(req),
    status: 'SUCCESS',
  });

  return {
    request: toSafeRequest(updatedStored),
    user: createdSafeUser,
  };
}

export async function rejectRegistrationRequest(
  req: Request,
  actor: { id?: string; name?: string; email?: string; role?: string },
  requestId: string,
  note?: string
): Promise<SafeRegistrationRequest> {
  const stored = await findStoredRequestById(requestId);
  if (!stored) {
    throw new AppError(404, 'Registration request not found.');
  }
  if (stored.status !== 'Pending') {
    throw new AppError(409, `This request has already been ${stored.status.toLowerCase()}.`);
  }

  const reviewedAtIso = new Date().toISOString();
  const updatedStored: StoredRegistrationRequest = {
    ...stored,
    status: 'Rejected',
    reviewedByUserId: actor.id || null,
    reviewedByName: actor.name || 'Super Admin',
    reviewNote: note?.trim() || null,
    reviewedAt: reviewedAtIso,
  };

  if (isDbConnected() && (await ensureRegistrationRequestsTableReady())) {
    await getDb().$executeRawUnsafe(
      `UPDATE "registration_requests"
       SET "status" = 'Rejected',
           "reviewed_by_user_id" = $2,
           "reviewed_by_name" = $3,
           "review_note" = $4,
           "reviewed_at" = $5::timestamptz
       WHERE "id" = $1`,
      stored.id,
      updatedStored.reviewedByUserId,
      updatedStored.reviewedByName,
      updatedStored.reviewNote,
      reviewedAtIso
    );
  } else {
    const fallback = loadFallbackRequests();
    const idx = fallback.findIndex((r) => r.id === stored.id);
    if (idx !== -1) fallback[idx] = updatedStored;
    saveFallbackRequests();
  }

  void recordAuditLog({
    organizationId: stored.organizationId,
    action: 'Rejected Registration Request',
    actorName: actor.name || 'Super Admin',
    actorEmail: actor.email,
    target: note?.trim() ? `${stored.email} (${note.trim()})` : stored.email,
    ip: extractClientIp(req),
    status: 'WARN',
  });

  return toSafeRequest(updatedStored);
}
