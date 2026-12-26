import { Request } from 'express';
import { isSuperAdminEmail } from '../config';
import { getDb, isDbConnected } from '../db/connection';
import { usersDb } from '../db/usersDb';
import { getAuditLogs, extractClientIp, recordAuditLog } from '../utils/auditLogger';
import { ensureOrgTokenStoreLoaded, getOrgTokenQuotaSummary } from './aiTokenUsageService';
import { countPendingRegistrationRequests } from './registrationRequestService';

export interface IntegrityCheckItem {
  id: string;
  label: string;
  status: 'PASS' | 'WARN';
  summary: string;
  count?: number;
}

export interface IntegrityVerificationReport {
  overallStatus: 'PASS' | 'WARN';
  checkedAt: string;
  durationMs: number;
  databaseConnected: boolean;
  checks: IntegrityCheckItem[];
}

const VALID_ROLES = new Set([
  'Super Admin',
  'Admin',
  'Manager',
  'Sales',
  'Support Executive',
  'Marketing Executive',
  'Viewer',
]);

/**
 * Runs genuine read-only backend consistency & security integrity checks
 * across audit logs, users/RBAC roles, organization links, AI token totals,
 * and pending registration requests.
 */
export async function verifySystemIntegrity(
  orgId: string | undefined,
  actor: { name?: string; email?: string } | undefined,
  req: Request
): Promise<IntegrityVerificationReport> {
  const startedAt = Date.now();
  const targetOrg = orgId || 'org_inbox_01';
  const dbActive = isDbConnected();
  const checks: IntegrityCheckItem[] = [];

  // 1. Audit log stream check
  const logs = await getAuditLogs(targetOrg);
  const nowMs = Date.now();
  const invalidAuditRows = logs.filter(
    (l) => !l.action?.trim() || !l.user?.trim() || !l.createdAt || Number.isNaN(Date.parse(l.createdAt))
  ).length;
  const futureAuditRows = logs.filter(
    (l) => l.createdAt && Date.parse(l.createdAt) > nowMs + 5 * 60_000
  ).length;
  checks.push({
    id: 'audit_stream',
    label: 'Audit Log Stream',
    status: invalidAuditRows === 0 && futureAuditRows === 0 ? 'PASS' : 'WARN',
    count: logs.length,
    summary:
      invalidAuditRows === 0 && futureAuditRows === 0
        ? `${logs.length} entries verified with valid actor, action, and timestamp.`
        : `Found ${invalidAuditRows} malformed and ${futureAuditRows} future-dated entry(s) out of ${logs.length}.`,
  });

  // 2. Users, duplicate emails & role governance check
  let usersList: Array<{ id: string; email: string; role: string; organizationId: string; status: string }> = [];
  if (dbActive) {
    try {
      usersList = await getDb().user.findMany({
        select: { id: true, email: true, role: true, organizationId: true, status: true },
      });
    } catch {
      usersList = usersDb.list();
    }
  } else {
    usersList = usersDb.list();
  }
  const emailCounts = new Map<string, number>();
  let invalidRoleCount = 0;
  let unconfiguredSuperAdminCount = 0;
  for (const u of usersList) {
    const emailKey = String(u.email || '').trim().toLowerCase();
    emailCounts.set(emailKey, (emailCounts.get(emailKey) || 0) + 1);
    if (!VALID_ROLES.has(u.role)) invalidRoleCount += 1;
    if (u.role === 'Super Admin' && !isSuperAdminEmail(u.email)) {
      unconfiguredSuperAdminCount += 1;
    }
  }
  const duplicateEmails = Array.from(emailCounts.values()).filter((c) => c > 1).length;
  const roleIssues = invalidRoleCount + duplicateEmails + unconfiguredSuperAdminCount;
  checks.push({
    id: 'users_rbac',
    label: 'Users & Role Governance',
    status: roleIssues === 0 ? 'PASS' : 'WARN',
    count: usersList.length,
    summary:
      roleIssues === 0
        ? `${usersList.length} user accounts checked — zero duplicate emails or invalid roles.`
        : `Issues: ${duplicateEmails} duplicate email(s), ${invalidRoleCount} invalid role(s), ${unconfiguredSuperAdminCount} stored Super Admin outside SUPER_ADMIN_EMAILS.`,
  });

  // 3. Organization tenant reference integrity
  if (dbActive) {
    try {
      const orgs = await getDb().organization.findMany({ select: { id: true } });
      const validOrgIds = new Set(orgs.map((o) => o.id));
      const [orphanUsers, orphanDeals, orphanLeads] = await Promise.all([
        getDb().user.count({ where: { organizationId: { notIn: Array.from(validOrgIds) } } }),
        getDb().deal.count({ where: { organizationId: { notIn: Array.from(validOrgIds) } } }),
        getDb().lead.count({ where: { organizationId: { notIn: Array.from(validOrgIds) } } }),
      ]);
      const totalOrphans = orphanUsers + orphanDeals + orphanLeads;
      checks.push({
        id: 'org_links',
        label: 'Organization Tenant Links',
        status: totalOrphans === 0 ? 'PASS' : 'WARN',
        count: orgs.length,
        summary:
          totalOrphans === 0
            ? `All users, deals, and leads belong to valid organizations (${orgs.length} orgs).`
            : `Found orphaned records: ${orphanUsers} user(s), ${orphanDeals} deal(s), ${orphanLeads} lead(s).`,
      });
    } catch {
      checks.push({
        id: 'org_links',
        label: 'Organization Tenant Links',
        status: 'WARN',
        summary: 'Unable to complete organization reference scan right now.',
      });
    }
  } else {
    checks.push({
      id: 'org_links',
      label: 'Organization Tenant Links',
      status: 'WARN',
      summary: 'PostgreSQL offline — checking local fallback mode only.',
    });
  }

  // 4. AI token ledger vs user sum reconciliation
  await ensureOrgTokenStoreLoaded(targetOrg);
  const quota = getOrgTokenQuotaSummary(targetOrg, { includeUsers: true });
  const orgToday = quota.dailyOrgTokensUsed ?? 0;
  const usersTodaySum = (quota.userUsage || []).reduce((acc, u) => acc + u.tokensUsedToday, 0);
  const diff = Math.abs(orgToday - usersTodaySum);
  checks.push({
    id: 'ai_token_reconciliation',
    label: 'AI Token Usage Consistency',
    status: diff === 0 ? 'PASS' : 'WARN',
    count: orgToday,
    summary:
      diff === 0
        ? `Org total today (${orgToday.toLocaleString()} tok) exactly matches sum of user records.`
        : `Org total today (${orgToday.toLocaleString()}) differs from attributed user sum (${usersTodaySum.toLocaleString()}) by ${diff.toLocaleString()} tok (earlier/unassigned).`,
  });

  // 5. Pending registration requests queue
  const pendingCount = await countPendingRegistrationRequests();
  checks.push({
    id: 'registration_queue',
    label: 'Pending Registration Requests',
    status: pendingCount === 0 ? 'PASS' : 'WARN',
    count: pendingCount,
    summary:
      pendingCount === 0
        ? 'No unreviewed registration requests waiting.'
        : `${pendingCount} pending registration request(s) awaiting Super Admin approval.`,
  });

  const overallStatus: 'PASS' | 'WARN' = checks.every((c) => c.status === 'PASS') ? 'PASS' : 'WARN';
  const durationMs = Date.now() - startedAt;
  const checkedAt = new Date().toISOString();

  await recordAuditLog({
    organizationId: targetOrg,
    action: 'Verified System & Audit Integrity',
    actorName: actor?.name || 'Administrator',
    actorEmail: actor?.email,
    target: `${checks.filter((c) => c.status === 'PASS').length}/${checks.length} checks passed (${durationMs}ms)`,
    ip: extractClientIp(req),
    status: overallStatus === 'PASS' ? 'SUCCESS' : 'WARN',
  });

  return {
    overallStatus,
    checkedAt,
    durationMs,
    databaseConnected: dbActive,
    checks,
  };
}
