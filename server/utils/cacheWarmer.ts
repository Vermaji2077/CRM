import { getDb, isDbConnected } from '../db/connection';
import { buildAuthenticatedCacheKey } from '../middleware/latencyLogger';
import { listPublicOrganizations, listTeamUsers } from '../services/authService';
import { listDeals } from '../services/dealPipelineService';
import { listLeads } from '../services/leadLifecycleService';
import { getNavCounts, getReportsOverview } from '../services/reportAnalyticsService';
import { getOrganizationSettings, listAccessibleOrganizations } from '../services/settingsGovernanceService';
import { getAuditLogsPage } from './auditLogger';
import { getNotifications } from './notificationLogger';
import {
  getSupportAndMarketingSummary,
  listCampaigns,
  listKnowledgeArticles,
  listSegments,
  listTickets,
  listWorkflows,
} from '../services/enterpriseService';
import { getOrgWhere } from './activityLogger';
import { performanceCache } from './performanceCache';
import { executePaginatedQuery, parsePaginationParams } from './queryHelpers';

const WARM_TTL_MS = 300_000;
const WARM_ROLES = [
  'Super Admin',
  'Admin',
  'Manager',
  'Sales',
  'Support Executive',
  'Marketing Executive',
] as const;

function cacheRoleEndpoints(orgId: string, fullUrls: string[], payload: any): void {
  for (const role of WARM_ROLES) {
    for (const fullUrl of fullUrls) {
      const urlPath = fullUrl.split('?')[0];
      const key = buildAuthenticatedCacheKey(urlPath, fullUrl, orgId, role, 'warmup');
      performanceCache.set(key, { statusCode: 200, payload }, WARM_TTL_MS);
    }
  }
}

async function listSimplePage(
  model: 'contact' | 'company' | 'task' | 'activity',
  orgId: string
): Promise<{ rows: any[]; meta: { total: number; page: number; pageSize: number } }> {
  const prisma = getDb();
  const where = { organizationId: getOrgWhere(orgId) };
  const pagination = parsePaginationParams({ page: '1', pageSize: '20' }, 20);
  const orderBy =
    model === 'task'
      ? [{ dueDate: 'asc' as const }, { createdAt: 'desc' as const }]
      : model === 'activity'
        ? [{ occurredAt: 'desc' as const }, { createdAt: 'desc' as const }]
        : ({ createdAt: 'desc' as const } as any);

  const { rows, total } = await executePaginatedQuery(
    (args) => (prisma[model] as any).findMany({ where, orderBy, ...args }),
    () => (prisma[model] as any).count({ where }),
    pagination
  );
  return { rows, meta: pagination.buildMeta(total, rows.length) };
}

/**
 * Pre-warms primary workspace read caches on server boot so first page loads
 * and repeat API calls respond immediately from memory without waiting on WAN RTT.
 */
export async function warmWorkspaceReadCaches(orgId: string = 'org_inbox_01'): Promise<void> {
  if (!isDbConnected()) return;

  try {
    // Warm up in compact waves of 3-4 queries so Prisma maintains a lean Neon pool without opening 10 idle sockets.
    const [publicOrgs, navCounts, overviewMonth, leadsPage] = await Promise.all([
      listPublicOrganizations(),
      getNavCounts(orgId),
      getReportsOverview(orgId, 'This Month'),
      listLeads(orgId, { page: '1', pageSize: '20' }),
    ]);

    const [dealsAll, dealsPage, contactsPage, companiesPage] = await Promise.all([
      listDeals(orgId, {}),
      listDeals(orgId, { page: '1', pageSize: '20' }),
      listSimplePage('contact', orgId),
      listSimplePage('company', orgId),
    ]);

    const [tasksPage, activitiesPage, teamUsers, orgNotifications] = await Promise.all([
      listSimplePage('task', orgId),
      listSimplePage('activity', orgId),
      listTeamUsers(orgId, {}),
      getNotifications({ organizationId: orgId, limit: 25 }),
    ]);

    const [superAdminSettings, superAdminOrgs, adminSettings, adminOrgs, auditPage] =
      await Promise.all([
        getOrganizationSettings(orgId, 'Super Admin'),
        listAccessibleOrganizations(orgId, 'Super Admin'),
        getOrganizationSettings(orgId, 'Admin'),
        listAccessibleOrganizations(orgId, 'Admin'),
        getAuditLogsPage(orgId, { limit: 20, skip: 0 }),
      ]);

    performanceCache.set(
      'http:public:/api/auth/organizations',
      { statusCode: 200, payload: { success: true, data: publicOrgs } },
      WARM_TTL_MS
    );

    cacheRoleEndpoints(orgId, ['/api/reports/nav-counts'], { success: true, data: navCounts });
    cacheRoleEndpoints(
      orgId,
      ['/api/reports/overview?period=This%20Month', '/api/reports/overview?period=This+Month'],
      { success: true, data: overviewMonth }
    );
    cacheRoleEndpoints(
      orgId,
      ['/api/leads?pageSize=20', '/api/leads?page=1&pageSize=20'],
      { success: true, data: leadsPage.rows, meta: leadsPage.meta }
    );
    cacheRoleEndpoints(orgId, ['/api/deals'], {
      success: true,
      data: dealsAll.rows,
      meta: dealsAll.meta,
    });
    cacheRoleEndpoints(
      orgId,
      ['/api/deals?pageSize=20', '/api/deals?page=1&pageSize=20'],
      { success: true, data: dealsPage.rows, meta: dealsPage.meta }
    );
    cacheRoleEndpoints(
      orgId,
      ['/api/contacts?pageSize=20', '/api/contacts?page=1&pageSize=20'],
      { success: true, data: contactsPage.rows, meta: contactsPage.meta }
    );
    cacheRoleEndpoints(
      orgId,
      ['/api/companies?pageSize=20', '/api/companies?page=1&pageSize=20'],
      { success: true, data: companiesPage.rows, meta: companiesPage.meta }
    );
    cacheRoleEndpoints(
      orgId,
      ['/api/tasks?pageSize=20', '/api/tasks?page=1&pageSize=20'],
      { success: true, data: tasksPage.rows, meta: tasksPage.meta }
    );
    cacheRoleEndpoints(
      orgId,
      ['/api/activities?pageSize=20', '/api/activities?page=1&pageSize=20'],
      { success: true, data: activitiesPage.rows, meta: activitiesPage.meta }
    );

    for (const [role, settings, orgs] of [
      ['Super Admin', superAdminSettings, superAdminOrgs],
      ['Admin', adminSettings, adminOrgs],
    ] as const) {
      performanceCache.set(
        buildAuthenticatedCacheKey('/api/settings/organization', '/api/settings/organization', orgId, role, 'warmup'),
        { statusCode: 200, payload: { success: true, data: settings } },
        WARM_TTL_MS
      );
      performanceCache.set(
        buildAuthenticatedCacheKey('/api/settings/organizations', '/api/settings/organizations', orgId, role, 'warmup'),
        { statusCode: 200, payload: { success: true, data: orgs } },
        WARM_TTL_MS
      );
    }

    for (const role of ['Super Admin', 'Admin', 'Manager'] as const) {
      performanceCache.set(
        buildAuthenticatedCacheKey('/api/auth/users', '/api/auth/users', orgId, role, 'warmup'),
        { statusCode: 200, payload: { success: true, data: teamUsers.data, meta: teamUsers.meta } },
        WARM_TTL_MS
      );
    }

    for (const role of ['Super Admin', 'Admin'] as const) {
      performanceCache.set(
        buildAuthenticatedCacheKey(
          '/api/settings/audit-logs',
          '/api/settings/audit-logs?page=1&pageSize=20',
          orgId,
          role,
          'warmup'
        ),
        {
          statusCode: 200,
          payload: {
            success: true,
            data: auditPage.items,
            meta: { total: auditPage.total, page: 1, pageSize: 20 },
          },
        },
        WARM_TTL_MS
      );
    }

    const unreadCount = orgNotifications.filter((n) => !n.isRead).length;
    const notifPayload = {
      success: true,
      data: orgNotifications,
      meta: { total: orgNotifications.length, unreadCount },
    };
    for (const user of teamUsers.data) {
      if (user?.id) {
        performanceCache.set(
          buildAuthenticatedCacheKey('/api/notifications', '/api/notifications?limit=25', orgId, user.role || 'Sales', user.id),
          { statusCode: 200, payload: notifPayload },
          WARM_TTL_MS
        );
        performanceCache.set(`ctx:${orgId}:notifications:${user.id}:25`, orgNotifications, WARM_TTL_MS);
      }
    }

    // Warm newly added Support, Marketing, Knowledge Base & Workflow endpoints
    const [ticketsList, segmentsList, campaignsList, kbList, workflowsList, entSummary] =
      await Promise.all([
        listTickets(orgId, {}),
        listSegments(orgId),
        listCampaigns(orgId),
        listKnowledgeArticles(orgId),
        listWorkflows(orgId),
        getSupportAndMarketingSummary(orgId),
      ]);

    cacheRoleEndpoints(orgId, ['/api/tickets'], {
      success: true,
      data: ticketsList,
      meta: { total: ticketsList.length },
    });
    cacheRoleEndpoints(orgId, ['/api/tickets/summary'], {
      success: true,
      data: entSummary.support,
    });
    cacheRoleEndpoints(orgId, ['/api/marketing/segments'], {
      success: true,
      data: segmentsList,
      meta: { total: segmentsList.length },
    });
    cacheRoleEndpoints(orgId, ['/api/marketing/campaigns'], {
      success: true,
      data: campaignsList,
      meta: { total: campaignsList.length },
    });
    cacheRoleEndpoints(orgId, ['/api/marketing/summary'], {
      success: true,
      data: entSummary.marketing,
    });
    cacheRoleEndpoints(orgId, ['/api/enterprise/knowledge'], {
      success: true,
      data: kbList,
    });

    for (const role of ['Super Admin', 'Admin', 'Manager'] as const) {
      performanceCache.set(
        buildAuthenticatedCacheKey('/api/enterprise/workflows', '/api/enterprise/workflows', orgId, role, 'warmup'),
        { statusCode: 200, payload: { success: true, data: workflowsList } },
        WARM_TTL_MS
      );
    }
  } catch {
    // Non-fatal warmup error
  }
}
