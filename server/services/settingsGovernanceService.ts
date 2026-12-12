import crypto from 'crypto';
import { Request } from 'express';
import { Prisma } from '@prisma/client';
import { getDb, isDbConnected, safeUserSelect } from '../db/connection';
import { seedDatabase } from '../db/seed';
import { getOrgWhere } from '../utils/activityLogger';
import { extractClientIp, recordAuditLog } from '../utils/auditLogger';
import { performanceCache, normalizeOrgKey } from '../utils/performanceCache';
import { escapeCsvCell } from '../utils/csv';
import { AppError } from '../utils/httpHelpers';

const inflightExports = new Map<string, Promise<string>>();

const PRIMARY_ORG_DEFAULT = {
  id: 'org_inbox_01',
  name: process.env.DEFAULT_ORG_NAME || 'Inbox Infotech Pvt. Ltd.',
  industry: 'Enterprise Software & IT Solutions',
  currency: 'INR',
  currencySymbol: '₹',
  timezone: 'Asia/Kolkata (IST +5:30)',
  plan: 'Enterprise' as const,
};

const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

const DEFAULT_RULES = [
  {
    id: 'sr_1',
    criterion: 'Decision-Maker Seniority',
    description: 'C-Level / VP (+30 max), Director (+20), Manager (+10)',
    points: 30,
  },
  {
    id: 'sr_2',
    criterion: 'Company Size / Headcount',
    description: 'Enterprise 500+ (+25), Mid-Market 100-499 (+15), SMB 10-99 (+10)',
    points: 25,
  },
  {
    id: 'sr_3',
    criterion: 'Inbound Acquisition Channel',
    description: 'Referral (+25), Website (+20), LinkedIn / Inbound (+15)',
    points: 25,
  },
  {
    id: 'sr_4',
    criterion: 'Engagement Frequency',
    description: 'Active touchpoints, calls logged, and pricing/demo activity',
    points: 20,
  },
];

async function findOrCreatePrimaryOrg(orgId?: string) {
  const prisma = getDb();
  const targetOrgId = orgId || 'org_inbox_01';
  const existing = await prisma.organization.findFirst({
    where: { id: getOrgWhere(targetOrgId) },
  });
  if (existing) return existing;

  return prisma.organization.create({
    data: {
      id: targetOrgId,
      name: PRIMARY_ORG_DEFAULT.name,
      industry: PRIMARY_ORG_DEFAULT.industry,
      currency: PRIMARY_ORG_DEFAULT.currency,
      currencySymbol: PRIMARY_ORG_DEFAULT.currencySymbol,
      timezone: PRIMARY_ORG_DEFAULT.timezone,
      fiscalYearStart: 'April',
      plan: PRIMARY_ORG_DEFAULT.plan,
    },
  });
}

export async function listAccessibleOrganizations(orgId?: string, role?: string) {
  const userOrgId = orgId || 'org_inbox_01';
  if (!isDbConnected()) {
    return [{ ...PRIMARY_ORG_DEFAULT, id: userOrgId, createdAt: new Date().toISOString() }];
  }

  if (role === 'Super Admin') {
    const orgList = await getDb().organization.findMany({ orderBy: { createdAt: 'asc' } });
    if (orgList.length > 0) return orgList;
  }

  return [await findOrCreatePrimaryOrg(userOrgId)];
}

export async function createTenantOrganization(
  req: Request,
  actor: { name?: string; email?: string } | undefined,
  body: Record<string, any>
) {
  const cleanName = typeof body?.name === 'string' ? body.name.trim() : '';
  const existing = await getDb().organization.findFirst({
    where: { name: { equals: cleanName, mode: 'insensitive' } },
  });
  if (existing) {
    throw new AppError(409, `An organization named "${existing.name}" already exists.`);
  }

  const rawCurrency = typeof body?.currency === 'string' ? body.currency : 'INR';
  const currencyCode = rawCurrency.trim().split(' ')[0].toUpperCase();
  const validCurrency = CURRENCY_SYMBOLS[currencyCode] ? currencyCode : 'INR';
  const currencySymbol = CURRENCY_SYMBOLS[validCurrency] || '₹';

  const industry =
    typeof body?.industry === 'string' && body.industry.trim()
      ? body.industry.trim()
      : 'Enterprise Software & IT Solutions';

  const timezone =
    typeof body?.timezone === 'string' && body.timezone.trim()
      ? body.timezone.trim()
      : 'Asia/Kolkata (IST +5:30)';

  const fiscalYearStart = body?.fiscalYearStart === 'January' ? 'January' : 'April';
  const validPlans = new Set(['Starter', 'Professional', 'Enterprise']);
  const plan = typeof body?.plan === 'string' && validPlans.has(body.plan) ? body.plan : 'Enterprise';

  const slug =
    cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 20) || 'tenant';
  const id = `org_${slug}_${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;

  const created = await getDb().organization.create({
    data: {
      id,
      name: cleanName,
      industry,
      currency: validCurrency,
      currencySymbol,
      timezone,
      fiscalYearStart,
      plan,
    },
  });

  performanceCache.delete('auth:public_organizations');

  void recordAuditLog({
    organizationId: created.id,
    action: `Provisioned Tenant Organization (${created.plan})`,
    actorName: actor?.name || 'Super Admin',
    actorEmail: actor?.email,
    target: `${created.name} (${created.id})`,
    ip: extractClientIp(req),
    status: 'SUCCESS',
  });

  return created;
}

export async function deleteTenantOrganization(targetIdRaw: string, actorOrgId?: string) {
  const targetId = String(targetIdRaw || '').trim();
  const protectedOrgs = new Set(['org_inbox_01', 'org_apex_02', 'org_starlight_03']);
  if (!targetId || protectedOrgs.has(targetId) || targetId === actorOrgId) {
    throw new AppError(400, 'Built-in or active organizations cannot be deleted.');
  }

  const prisma = getDb();
  const deleted = await prisma.organization.deleteMany({ where: { id: targetId } });
  if (deleted.count === 0) {
    throw new AppError(404, 'Organization not found.');
  }

  await Promise.all([
    prisma.auditLog.deleteMany({ where: { organizationId: targetId } }).catch(() => {}),
    prisma.notification.deleteMany({ where: { organizationId: targetId } }).catch(() => {}),
    prisma.activity.deleteMany({ where: { organizationId: targetId } }).catch(() => {}),
    prisma.task.deleteMany({ where: { organizationId: targetId } }).catch(() => {}),
    prisma.deal.deleteMany({ where: { organizationId: targetId } }).catch(() => {}),
    prisma.contact.deleteMany({ where: { organizationId: targetId } }).catch(() => {}),
    prisma.lead.deleteMany({ where: { organizationId: targetId } }).catch(() => {}),
    prisma.company.deleteMany({ where: { organizationId: targetId } }).catch(() => {}),
    prisma.user.deleteMany({ where: { organizationId: targetId } }).catch(() => {}),
  ]);

  performanceCache.delete('auth:public_organizations');
  performanceCache.delete(`auth:org:exists:${targetId}`);
  performanceCache.invalidatePrefix('http:public:');
  performanceCache.invalidateOrg(targetId);

  return targetId;
}

export async function getOrganizationSettings(orgId?: string, role?: string) {
  const canViewUsers = role === 'Super Admin' || role === 'Admin' || role === 'Manager';
  const [org, teamUsers] = await Promise.all([
    findOrCreatePrimaryOrg(orgId),
    canViewUsers
      ? getDb().user.findMany({
          where: { organizationId: getOrgWhere(orgId) },
          select: safeUserSelect,
        })
      : Promise.resolve([]),
  ]);

  const weights = (org.scoringWeights as Record<string, number>) || {
    seniority: 30,
    companySize: 25,
    inboundChannel: 25,
    engagement: 20,
  };
  const rawRules = Array.isArray(org.scoringRules) ? org.scoringRules : [];
  const rules = rawRules.length > 0 ? rawRules : DEFAULT_RULES;

  return {
    id: org.id,
    orgName: org.name,
    industry: org.industry,
    currency: org.currency || 'INR',
    currencySymbol: org.currencySymbol || CURRENCY_SYMBOLS[org.currency] || '₹',
    timezone: org.timezone || 'Asia/Kolkata',
    fiscalYearStart: org.fiscalYearStart || 'April',
    plan: org.plan || 'Enterprise',
    scoringWeights: weights,
    scoringRules: rules,
    customFields: Array.isArray(org.customFields) ? org.customFields : [],
    users: teamUsers.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      status: (u.status || 'Active') as 'Active' | 'Inactive',
    })),
  };
}

export async function updateOrganizationSettings(
  req: Request,
  actor: { name?: string; email?: string; organizationId?: string } | undefined,
  body: Record<string, any>
) {
  const targetOrgId = actor?.organizationId || 'org_inbox_01';
  const { orgName, name, currency, timezone, fiscalYearStart, industry, customFields } = body;
  const updates: Record<string, any> = {};

  if (typeof (orgName || name) === 'string' && (orgName || name).trim().length >= 2) {
    updates.name = (orgName || name).trim();
  }
  if (typeof currency === 'string' && currency.trim()) {
    const code = currency.trim().split(' ')[0].toUpperCase();
    updates.currency = code;
    updates.currencySymbol = CURRENCY_SYMBOLS[code] || '₹';
  }
  if (typeof timezone === 'string' && timezone.trim()) updates.timezone = timezone.trim();
  if (typeof fiscalYearStart === 'string' && fiscalYearStart.trim()) updates.fiscalYearStart = fiscalYearStart.trim();
  if (typeof industry === 'string' && industry.trim()) updates.industry = industry.trim();
  if (Array.isArray(customFields)) updates.customFields = customFields as Prisma.InputJsonValue;

  let updatedOrg: any;
  if (Object.keys(updates).length > 0) {
    try {
      updatedOrg = await getDb().organization.update({ where: { id: targetOrgId }, data: updates });
    } catch (err: any) {
      if (err?.code === 'P2025') {
        const org = await findOrCreatePrimaryOrg(targetOrgId);
        updatedOrg = await getDb().organization.update({ where: { id: org.id }, data: updates });
      } else {
        throw err;
      }
    }
  } else {
    updatedOrg = await findOrCreatePrimaryOrg(targetOrgId);
  }

  if (Object.keys(updates).length > 0) {
    void recordAuditLog({
      organizationId: updatedOrg.id,
      action: 'Updated Organization Profile & Fiscal Rules',
      actorName: actor?.name || 'Administrator',
      actorEmail: actor?.email,
      target: `${updatedOrg.name} (${updatedOrg.id})`,
      ip: extractClientIp(req),
      status: 'INFO',
    });
  }

  return {
    id: updatedOrg.id,
    orgName: updatedOrg.name,
    industry: updatedOrg.industry,
    currency: updatedOrg.currency,
    currencySymbol: updatedOrg.currencySymbol,
    timezone: updatedOrg.timezone,
    fiscalYearStart: updatedOrg.fiscalYearStart,
    scoringWeights: updatedOrg.scoringWeights,
    scoringRules: updatedOrg.scoringRules,
    customFields: updatedOrg.customFields,
  };
}

export async function updateScoringRules(
  req: Request,
  actor: { name?: string; email?: string; organizationId?: string } | undefined,
  body: { scoringWeights?: Record<string, any>; scoringRules?: any[] }
) {
  const targetOrgId = actor?.organizationId || 'org_inbox_01';
  const { scoringWeights, scoringRules } = body;
  const updates: Record<string, any> = {};

  if (scoringWeights && typeof scoringWeights === 'object') {
    updates.scoringWeights = {
      seniority: Math.max(0, Math.min(60, Number(scoringWeights.seniority ?? 30))),
      companySize: Math.max(0, Math.min(60, Number(scoringWeights.companySize ?? 25))),
      inboundChannel: Math.max(0, Math.min(60, Number(scoringWeights.inboundChannel ?? 25))),
      engagement: Math.max(0, Math.min(60, Number(scoringWeights.engagement ?? 20))),
    } as Prisma.InputJsonValue;
  }

  if (Array.isArray(scoringRules)) {
    updates.scoringRules = scoringRules as Prisma.InputJsonValue;
  }

  let updatedOrg: any;
  if (Object.keys(updates).length > 0) {
    try {
      updatedOrg = await getDb().organization.update({ where: { id: targetOrgId }, data: updates });
    } catch (err: any) {
      if (err?.code === 'P2025') {
        const org = await findOrCreatePrimaryOrg(targetOrgId);
        updatedOrg = await getDb().organization.update({ where: { id: org.id }, data: updates });
      } else {
        throw err;
      }
    }
  } else {
    updatedOrg = await findOrCreatePrimaryOrg(targetOrgId);
  }

  if (Object.keys(updates).length > 0) {
    void recordAuditLog({
      organizationId: updatedOrg.id,
      action: 'Updated AI Lead Scoring Weights',
      actorName: actor?.name || 'Administrator',
      actorEmail: actor?.email,
      target: `${updatedOrg.name} Scoring Policy`,
      ip: extractClientIp(req),
      status: 'INFO',
    });
  }

  return {
    scoringWeights: updatedOrg.scoringWeights,
    scoringRules: updatedOrg.scoringRules,
  };
}

function buildGovernanceBackupCsv(params: {
  organization: any;
  leads: any[];
  contacts: any[];
  companies: any[];
  deals: any[];
  tasks: any[];
  activities: any[];
}): string {
  const rows: Array<Array<unknown>> = [
    [
      'EntityType',
      'RecordID',
      'OrganizationId',
      'NameOrTitle',
      'CompanyOrRelated',
      'EmailOrType',
      'PhoneOrValue',
      'StageOrStatus',
      'OwnerOrAssignee',
      'CreatedAt',
      'Details',
    ],
  ];

  if (params.organization) {
    rows.push([
      'Organization',
      params.organization.id,
      params.organization.id,
      params.organization.name,
      params.organization.industry,
      params.organization.currency,
      params.organization.plan,
      'Active',
      'System',
      params.organization.createdAt || '',
      params.organization.timezone || '',
    ]);
  }
  for (const l of params.leads) {
    rows.push([
      'Lead',
      l.id,
      l.organizationId,
      l.name,
      l.companyName,
      l.email,
      l.estimatedValue ?? '',
      l.status,
      l.ownerName || '',
      l.createdAt || '',
      `Source: ${l.source || ''} | Score: ${l.leadScore ?? ''}`,
    ]);
  }
  for (const c of params.contacts) {
    rows.push([
      'Contact',
      c.id,
      c.organizationId,
      c.name,
      c.companyName,
      c.email,
      c.phone || '',
      c.status,
      c.ownerName || '',
      c.createdAt || '',
      `${c.jobTitle || ''} | ${c.location || ''}`,
    ]);
  }
  for (const co of params.companies) {
    rows.push([
      'Company',
      co.id,
      co.organizationId,
      co.name,
      co.industry || '',
      co.website || '',
      co.annualRevenue ?? '',
      co.status || 'Active',
      co.ownerName || '',
      co.createdAt || '',
      co.location || '',
    ]);
  }
  for (const d of params.deals) {
    rows.push([
      'Deal',
      d.id,
      d.organizationId,
      d.name,
      d.companyName || '',
      `${d.probability ?? 0}%`,
      d.value ?? 0,
      d.stage,
      d.ownerName || '',
      d.createdAt || '',
      `Expected Close: ${d.expectedCloseDate || ''}`,
    ]);
  }
  for (const t of params.tasks) {
    rows.push([
      'Task',
      t.id,
      t.organizationId,
      t.title,
      t.relatedEntityName || t.relatedCompanyName || '',
      t.priority,
      t.dueDate || '',
      t.status,
      t.assignedToName || '',
      t.createdAt || '',
      t.description || '',
    ]);
  }
  for (const a of params.activities) {
    rows.push([
      'Activity',
      a.id,
      a.organizationId,
      a.title,
      a.relatedEntityName || a.relatedCompanyName || '',
      a.type,
      '',
      'Logged',
      a.performedByName || '',
      a.occurredAt || a.createdAt || '',
      a.description || '',
    ]);
  }

  return rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
}

function getOrBuildExport(cacheKey: string, builder: () => Promise<string>): Promise<string> {
  const cached = performanceCache.get<string>(cacheKey);
  if (cached) return Promise.resolve(cached);

  let pending = inflightExports.get(cacheKey);
  if (!pending) {
    pending = builder()
      .then((content) => {
        performanceCache.set(cacheKey, content, 15_000);
        return content;
      })
      .finally(() => {
        inflightExports.delete(cacheKey);
      });
    inflightExports.set(cacheKey, pending);
  }
  return pending;
}

export async function exportGovernanceCsv(
  req: Request,
  actor: { name?: string; email?: string; organizationId?: string } | undefined
) {
  const prisma = getDb();
  const orgId = actor?.organizationId;
  const orgKey = normalizeOrgKey(orgId);
  const today = new Date().toISOString().split('T')[0];

  const csvContent = await getOrBuildExport(`ctx:${orgKey}:export:csv`, async () => {
    const orgWhere = getOrgWhere(orgId);
    const [organization, leads, contacts, companies, deals, tasks, activities] = await Promise.all([
      prisma.organization.findFirst({
        where: { id: orgWhere },
        select: { id: true, name: true, industry: true, currency: true, plan: true, timezone: true, createdAt: true },
      }),
      prisma.lead.findMany({
        where: { organizationId: orgWhere, isDeleted: false },
        select: { id: true, organizationId: true, name: true, companyName: true, email: true, estimatedValue: true, status: true, ownerName: true, createdAt: true, source: true, leadScore: true },
      }),
      prisma.contact.findMany({
        where: { organizationId: orgWhere },
        select: { id: true, organizationId: true, name: true, companyName: true, email: true, phone: true, status: true, ownerName: true, createdAt: true, jobTitle: true, location: true },
      }),
      prisma.company.findMany({
        where: { organizationId: orgWhere },
        select: { id: true, organizationId: true, name: true, industry: true, website: true, annualRevenue: true, status: true, ownerName: true, createdAt: true, location: true },
      }),
      prisma.deal.findMany({
        where: { organizationId: orgWhere },
        select: { id: true, organizationId: true, name: true, companyName: true, probability: true, value: true, stage: true, ownerName: true, createdAt: true, expectedCloseDate: true },
      }),
      prisma.task.findMany({
        where: { organizationId: orgWhere },
        select: { id: true, organizationId: true, title: true, relatedEntityName: true, relatedCompanyName: true, priority: true, dueDate: true, status: true, assignedToName: true, createdAt: true, description: true },
      }),
      prisma.activity.findMany({
        where: { organizationId: orgWhere },
        select: { id: true, organizationId: true, title: true, relatedEntityName: true, relatedCompanyName: true, type: true, performedByName: true, occurredAt: true, createdAt: true, description: true },
      }),
    ]);
    return buildGovernanceBackupCsv({ organization, leads, contacts, companies, deals, tasks, activities });
  });

  void recordAuditLog({
    organizationId: orgId || 'org_inbox_01',
    action: 'Exported Governance CSV Backup Snapshot',
    actorName: actor?.name || 'Administrator',
    actorEmail: actor?.email,
    target: `InboxSalesCRM_Backup_${today}.csv`,
    ip: extractClientIp(req),
    status: 'INFO',
  });

  return { filename: `InboxSalesCRM_Backup_${today}.csv`, content: csvContent };
}

export async function exportGovernanceJson(
  req: Request,
  actor: { name?: string; email?: string; organizationId?: string } | undefined
) {
  const prisma = getDb();
  const orgId = actor?.organizationId;
  const orgKey = normalizeOrgKey(orgId);
  const today = new Date().toISOString().split('T')[0];

  const jsonPayload = await getOrBuildExport(`ctx:${orgKey}:export:json`, async () => {
    const orgWhere = getOrgWhere(orgId);
    const [organization, leadRows, contactRows, companyRows, dealRows, taskRows, activityRows] =
      await Promise.all([
        prisma.organization.findFirst({ where: { id: orgWhere } }),
        prisma.lead.findMany({ where: { organizationId: orgWhere, isDeleted: false } }),
        prisma.contact.findMany({ where: { organizationId: orgWhere } }),
        prisma.company.findMany({ where: { organizationId: orgWhere } }),
        prisma.deal.findMany({ where: { organizationId: orgWhere } }),
        prisma.task.findMany({ where: { organizationId: orgWhere } }),
        prisma.activity.findMany({ where: { organizationId: orgWhere } }),
      ]);

    return JSON.stringify({
      exportedAt: new Date().toISOString(),
      service: 'Inbox Sales CRM Governance Backup',
      organization,
      counts: {
        leads: leadRows.length,
        contacts: contactRows.length,
        companies: companyRows.length,
        deals: dealRows.length,
        tasks: taskRows.length,
        activities: activityRows.length,
      },
      data: {
        leads: leadRows,
        contacts: contactRows,
        companies: companyRows,
        deals: dealRows,
        tasks: taskRows,
        activities: activityRows,
      },
    });
  });

  void recordAuditLog({
    organizationId: orgId || 'org_inbox_01',
    action: 'Exported Governance JSON Backup Snapshot',
    actorName: actor?.name || 'Administrator',
    actorEmail: actor?.email,
    target: `InboxSalesCRM_Backup_${today}.json`,
    ip: extractClientIp(req),
    status: 'INFO',
  });

  return { filename: `InboxSalesCRM_Backup_${today}.json`, content: jsonPayload };
}

export async function resetDemoDatabase() {
  if (process.env.ENABLE_DEMO_SEED !== 'true') {
    throw new AppError(403, 'Demo database reset is disabled in production deployments.');
  }
  if (!isDbConnected()) {
    throw new AppError(503, 'Database disconnected.');
  }
  await seedDatabase(true);
}
