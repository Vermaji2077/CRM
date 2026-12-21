import { getDb, isDbConnected } from '../db/connection';
import { getOrgIds, getOrgWhere } from '../utils/activityLogger';
import { normalizeOrgKey, performanceCache } from '../utils/performanceCache';
import { buildRevenueIntelligenceReport } from '../../src/utils/revenueIntelligence';
import {
  Activity,
  Company,
  Contact,
  Deal,
  DealStage,
  Lead,
  LeadSource,
  LeadStatus,
  RevenueIntelligenceReport,
  Role,
  User,
} from '../../src/types';
import { listTickets } from './enterpriseService';

const inflightReports = new Map<string, Promise<RevenueIntelligenceReport>>();

/**
 * Computes and caches per-organization Revenue Intelligence covering:
 * forecasting (deal age + stage velocity + rep history + seasonality),
 * win-probability & slippage alerts, lead & account scoring, churn & expansion
 * modeling, and historical next-best-action routing.
 */
export async function getOrganizationRevenueIntelligence(
  orgId?: string
): Promise<RevenueIntelligenceReport> {
  const orgKey = normalizeOrgKey(orgId);
  const cacheKey = `ctx:${orgKey}:ai:revenue_intelligence`;
  const cached = performanceCache.get<RevenueIntelligenceReport>(cacheKey);
  if (cached) return cached;

  const existing = inflightReports.get(cacheKey);
  if (existing) return existing;

  const work = (async (): Promise<RevenueIntelligenceReport> => {
    const tickets = await listTickets(orgId, {});
    let deals: Deal[] = [];
    let leads: Lead[] = [];
    let companies: Company[] = [];
    let contacts: Contact[] = [];
    let activities: Activity[] = [];
    let users: Array<Pick<User, 'id' | 'name' | 'role' | 'status'>> = [];

    if (isDbConnected()) {
      const db = getDb();
      const orgWhere = getOrgWhere(orgId);
      const [dbDeals, dbLeads, dbCompanies, dbContacts, dbActivities, dbUsers] = await Promise.all([
        db.deal.findMany({
          where: { organizationId: orgWhere },
          orderBy: { updatedAt: 'desc' },
          take: 250,
        }),
        db.lead.findMany({
          where: { organizationId: orgWhere, isDeleted: false },
          orderBy: [{ leadScore: 'desc' }, { updatedAt: 'desc' }],
          take: 250,
        }),
        db.company.findMany({
          where: { organizationId: orgWhere },
          orderBy: { updatedAt: 'desc' },
          take: 200,
        }),
        db.contact.findMany({
          where: { organizationId: orgWhere },
          take: 300,
        }),
        db.activity.findMany({
          where: { organizationId: orgWhere },
          orderBy: { occurredAt: 'desc' },
          take: 400,
        }),
        db.user.findMany({
          where: { organizationId: orgWhere },
          select: { id: true, name: true, role: true, status: true },
        }),
      ]);

      deals = dbDeals.map((d) => ({
        id: d.id,
        organizationId: d.organizationId,
        name: d.name,
        companyId: d.companyId,
        companyName: d.companyName,
        contactId: d.contactId || undefined,
        contactName: d.contactName || '',
        value: Number(d.value || 0),
        stage: d.stage as DealStage,
        probability: Number(d.probability || 0),
        ownerId: d.ownerId,
        ownerName: d.ownerName,
        expectedCloseDate: d.expectedCloseDate,
        lostReason: d.lostReason || undefined,
        actualCloseDate: d.actualCloseDate || undefined,
        stageUpdatedAt: d.stageUpdatedAt || undefined,
        createdAt: d.createdAt.toISOString(),
        updatedAt: d.updatedAt.toISOString(),
      }));

      leads = dbLeads.map((l) => ({
        id: l.id,
        organizationId: l.organizationId,
        name: l.name,
        companyName: l.companyName,
        email: l.email,
        phone: l.phone,
        source: l.source as LeadSource,
        status: l.status as LeadStatus,
        leadScore: l.leadScore,
        companySize: l.companySize || undefined,
        engagementCount: l.engagementCount,
        lastContactedAt: l.lastContactedAt || undefined,
        ownerId: l.ownerId,
        ownerName: l.ownerName,
        estimatedValue: Number(l.estimatedValue || 0),
        title: l.title || undefined,
        createdAt: l.createdAt.toISOString(),
        updatedAt: l.updatedAt.toISOString(),
      }));

      companies = dbCompanies.map((c) => ({
        id: c.id,
        organizationId: c.organizationId,
        name: c.name,
        industry: c.industry,
        website: c.website || '',
        phone: c.phone || '',
        email: c.email || '',
        location: c.location || '',
        employees: c.employees || '',
        annualRevenue: c.annualRevenue || undefined,
        ownerId: c.ownerId || '',
        ownerName: c.ownerName || '',
        status: (c.status as Company['status']) || 'Prospect',
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
      }));

      contacts = dbContacts.map((ct) => ({
        id: ct.id,
        organizationId: ct.organizationId,
        name: ct.name,
        companyId: ct.companyId,
        companyName: ct.companyName,
        email: ct.email,
        phone: ct.phone || '',
        jobTitle: ct.jobTitle || '',
        ownerId: ct.ownerId || '',
        ownerName: ct.ownerName || '',
        lastActivityAt: ct.updatedAt.toISOString(),
        status: (ct.status as Contact['status']) || 'Active',
        createdAt: ct.createdAt.toISOString(),
        updatedAt: ct.updatedAt.toISOString(),
      }));

      activities = dbActivities.map((a) => ({
        id: a.id,
        organizationId: a.organizationId,
        type: a.type as Activity['type'],
        title: a.title,
        description: a.description,
        performedById: a.performedById || '',
        performedByName: a.performedByName,
        occurredAt: a.occurredAt,
        relatedEntityId: a.relatedEntityId || undefined,
        relatedEntityType: (a.relatedEntityType as Activity['relatedEntityType']) || undefined,
        relatedEntityName: a.relatedEntityName || undefined,
        relatedLeadId: a.relatedLeadId || undefined,
        relatedContactId: a.relatedContactId || undefined,
        relatedCompanyId: a.relatedCompanyId || undefined,
        relatedCompanyName: a.relatedCompanyName || undefined,
        relatedDealId: a.relatedDealId || undefined,
        outcome: a.outcome || undefined,
      }));

      users = dbUsers.map((u) => ({
        id: u.id,
        name: u.name,
        role: u.role as Role,
        status: (u.status as User['status']) || 'Active',
      }));
    } else {
      const orgIds = new Set(getOrgIds(orgId));
      const [
        { MOCK_DEALS },
        { MOCK_LEADS },
        { MOCK_COMPANIES },
        { MOCK_CONTACTS },
        { MOCK_ACTIVITIES },
        { MOCK_USERS },
        { MULTI_TENANT_MOCK_ADDITIONS },
      ] = await Promise.all([
        import('../../src/mock/deals'),
        import('../../src/mock/leads'),
        import('../../src/mock/companies'),
        import('../../src/mock/contacts'),
        import('../../src/mock/activities'),
        import('../../src/mock/users'),
        import('../../src/mock/multiTenantData'),
      ]);

      deals = [...MOCK_DEALS, ...MULTI_TENANT_MOCK_ADDITIONS.deals].filter((d) =>
        orgIds.has(d.organizationId)
      );
      leads = [...MOCK_LEADS, ...MULTI_TENANT_MOCK_ADDITIONS.leads].filter((l) =>
        orgIds.has(l.organizationId)
      );
      companies = [...MOCK_COMPANIES, ...MULTI_TENANT_MOCK_ADDITIONS.companies].filter((c) =>
        orgIds.has(c.organizationId)
      );
      contacts = [...MOCK_CONTACTS, ...MULTI_TENANT_MOCK_ADDITIONS.contacts].filter((c) =>
        orgIds.has(c.organizationId)
      );
      activities = [...MOCK_ACTIVITIES, ...MULTI_TENANT_MOCK_ADDITIONS.activities].filter((a) =>
        orgIds.has(a.organizationId)
      );
      users = [...MOCK_USERS, ...MULTI_TENANT_MOCK_ADDITIONS.users].filter((u) =>
        orgIds.has(u.organizationId)
      );
    }

    const report = buildRevenueIntelligenceReport({
      deals,
      leads,
      companies,
      contacts,
      activities,
      tickets,
      users,
    });
    performanceCache.set(cacheKey, report, 15_000);
    return report;
  })().finally(() => {
    inflightReports.delete(cacheKey);
  });

  inflightReports.set(cacheKey, work);
  return work;
}
