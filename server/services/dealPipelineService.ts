import { Prisma } from '@prisma/client';
import { getDb } from '../db/connection';
import { buildDateRangeQuery, getOrgWhere, logServerActivity } from '../utils/activityLogger';
import { recordNotification } from '../utils/notificationLogger';
import { triggerMatchingWorkflows } from './enterpriseService';
import {
  buildSearchOr,
  cleanupEntityActivities,
  executePaginatedQuery,
  parsePaginationParams,
  parseSortParams,
} from '../utils/queryHelpers';
import { AppError } from '../utils/httpHelpers';
import {
  assertOwnerReassignmentAllowed,
  assertRecordOwnership,
  hasOrgWideWriteAccess,
} from '../utils/ownershipAcl';

const DEFAULT_STAGE_PROBABILITIES: Record<string, number> = {
  New: 10,
  Qualified: 30,
  Proposal: 60,
  Negotiation: 75,
  Won: 100,
  Lost: 0,
};

function formatINR(value: number): string {
  return `₹${Number(value || 0).toLocaleString('en-IN')}`;
}

export async function listDeals(orgId: string | undefined, query: Record<string, unknown>) {
  const prisma = getDb();
  const {
    stage,
    ownerId,
    companyId,
    dateRange,
    startDate,
    endDate,
    search,
    sortBy = 'updatedAt',
    sortOrder = 'desc',
  } = query;

  const where: Prisma.DealWhereInput = { organizationId: getOrgWhere(orgId) };
  if (stage && stage !== 'All') where.stage = String(stage);
  if (ownerId && ownerId !== 'All') where.ownerId = String(ownerId);
  if (companyId && typeof companyId === 'string') where.companyId = companyId;

  const dateBounds = buildDateRangeQuery(dateRange, startDate, endDate);
  if (dateBounds) {
    where.createdAt = {
      ...(dateBounds.start ? { gte: dateBounds.start } : {}),
      ...(dateBounds.end ? { lte: dateBounds.end } : {}),
    };
  }

  const searchOr = buildSearchOr(search, ['name', 'companyName', 'contactName', 'ownerName']);
  if (searchOr) where.OR = searchOr;

  const allowedSortFields = new Set(['value', 'expectedCloseDate', 'probability', 'createdAt', 'updatedAt', 'name']);
  const { sortField, sortDir } = parseSortParams(sortBy, sortOrder, allowedSortFields, 'updatedAt');
  const pagination = parsePaginationParams(query);

  const { rows, total } = await executePaginatedQuery(
    (args) =>
      prisma.deal.findMany({
        where,
        orderBy: { [sortField]: sortDir },
        ...args,
      }),
    () => prisma.deal.count({ where }),
    pagination
  );
  return { rows, meta: pagination.hasPagination ? pagination.buildMeta(total, rows.length) : { total } };
}

export async function getDealById(orgId: string | undefined, dealId: string) {
  const prisma = getDb();
  const orgWhere = getOrgWhere(orgId);
  const orgList = typeof orgWhere === 'string' ? [orgWhere] : orgWhere.in;
  const [dealRows, activities] = await Promise.all([
    prisma.$queryRaw<Array<{ dealJson: any; companyJson: any; contactJson: any }>>`
      SELECT
        json_build_object(
          'id', d."id",
          'organizationId', d."organization_id",
          'name', d."name",
          'companyId', d."company_id",
          'companyName', d."company_name",
          'contactId', d."contact_id",
          'contactName', d."contact_name",
          'value', d."value",
          'stage', d."stage",
          'probability', d."probability",
          'expectedCloseDate', d."expected_close_date",
          'ownerId', d."owner_id",
          'ownerName', d."owner_name",
          'lostReason', d."lost_reason",
          'actualCloseDate', d."actual_close_date",
          'stageUpdatedAt', d."stage_updated_at",
          'notes', d."notes",
          'createdAt', d."created_at",
          'updatedAt', d."updated_at"
        ) AS "dealJson",
        CASE WHEN c."id" IS NOT NULL THEN json_build_object(
          'id', c."id",
          'organizationId', c."organization_id",
          'name', c."name",
          'industry', c."industry",
          'website', c."website",
          'phone', c."phone",
          'email', c."email",
          'location', c."location",
          'employees', c."employees",
          'annualRevenue', c."annual_revenue",
          'status', c."status",
          'ownerId', c."owner_id",
          'ownerName', c."owner_name",
          'notes', c."notes",
          'createdAt', c."created_at",
          'updatedAt', c."updated_at"
        ) ELSE NULL END AS "companyJson",
        CASE WHEN ct."id" IS NOT NULL THEN json_build_object(
          'id', ct."id",
          'organizationId', ct."organization_id",
          'name', ct."name",
          'email', ct."email",
          'phone', ct."phone",
          'companyId', ct."company_id",
          'companyName', ct."company_name",
          'jobTitle', ct."job_title",
          'status', ct."status",
          'avatarUrl', ct."avatar_url",
          'location', ct."location",
          'linkedin', ct."linkedin",
          'twitter', ct."twitter",
          'ownerId', ct."owner_id",
          'ownerName', ct."owner_name",
          'notes', ct."notes",
          'createdAt', ct."created_at",
          'updatedAt', ct."updated_at"
        ) ELSE NULL END AS "contactJson"
      FROM "deals" d
      LEFT JOIN "companies" c
        ON c."id" = d."company_id" AND c."organization_id" = d."organization_id"
      LEFT JOIN "contacts" ct
        ON ct."id" = d."contact_id" AND ct."organization_id" = d."organization_id"
      WHERE d."id" = ${dealId}
        AND d."organization_id" = ANY(${orgList}::text[])
      LIMIT 1
    `,
    prisma.activity.findMany({
      where: {
        organizationId: orgWhere,
        relatedEntityId: dealId,
        relatedEntityType: 'Deal',
      },
      orderBy: { occurredAt: 'desc' },
      take: 25,
    }),
  ]);
  const row = dealRows[0];
  if (!row || !row.dealJson) {
    throw new AppError(404, 'Deal not found.');
  }

  return {
    ...row.dealJson,
    company: row.companyJson || null,
    contact: row.contactJson || null,
    activities,
  };
}

export async function createDeal(
  user: { id?: string; name?: string; role?: string; organizationId?: string } | undefined,
  body: Record<string, any>
) {
  const prisma = getDb();
  const orgId = user?.organizationId || 'org_inbox_01';
  const id = `deal_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const nowIso = new Date().toISOString();
  const stage = body.stage || 'New';
  const probability =
    typeof body.probability === 'number'
      ? body.probability
      : DEFAULT_STAGE_PROBABILITIES[stage] ?? 10;

  assertOwnerReassignmentAllowed(user, body.ownerId, undefined, 'deal');
  const resolvedOwnerId = hasOrgWideWriteAccess(user?.role)
    ? body.ownerId || user?.id || 'usr_1'
    : user?.id || 'usr_1';
  const resolvedOwnerName = hasOrgWideWriteAccess(user?.role)
    ? body.ownerName || user?.name || 'Administrator'
    : user?.name || 'Account Executive';

  const newDeal = await prisma.deal.create({
    data: {
      ...(body as any),
      id,
      organizationId: orgId,
      probability,
      ownerId: resolvedOwnerId,
      ownerName: resolvedOwnerName,
      stageUpdatedAt: body.stageUpdatedAt || nowIso,
      actualCloseDate:
        stage === 'Won' || stage === 'Lost' ? body.actualCloseDate || nowIso : body.actualCloseDate,
    },
  });

  void logServerActivity({
    organizationId: orgId,
    type: 'Note',
    title: `Deal Created: ${newDeal.name}`,
    description: `Created deal worth ${formatINR(newDeal.value)} in stage ${stage} (${probability}% probability).`,
    performedById: newDeal.ownerId,
    performedByName: user?.name || newDeal.ownerName,
    occurredAt: nowIso,
    relatedEntityId: newDeal.id,
    relatedEntityType: 'Deal',
    relatedEntityName: newDeal.name,
  }).catch(() => {});

  void recordNotification({
    organizationId: orgId,
    title: `New Deal: ${newDeal.name}`,
    detail: `${newDeal.companyName} • ${formatINR(newDeal.value)}`,
    meta: `${stage} (${probability}%)`,
    to: `/deals?open=${encodeURIComponent(newDeal.id)}`,
    severity: 'info',
  });

  return newDeal;
}

export async function updateDeal(
  orgId: string | undefined,
  dealId: string,
  body: Record<string, any>,
  actor?: { id?: string; role?: string }
) {
  const prisma = getDb();
  const orgWhere = getOrgWhere(orgId);
  const existing = await prisma.deal.findFirst({
    where: { id: dealId, organizationId: orgWhere },
    select: { id: true, stage: true, ownerId: true },
  });
  if (!existing) {
    throw new AppError(404, 'Deal not found.');
  }

  if (actor) {
    assertRecordOwnership(actor, existing.ownerId, 'deal');
    assertOwnerReassignmentAllowed(actor, body.ownerId, existing.ownerId, 'deal');
  }

  const nowIso = new Date().toISOString();
  const updatePayload: Record<string, any> = { ...body };
  if (body.stage && body.stage !== existing.stage) {
    updatePayload.stageUpdatedAt = nowIso;
    if (body.stage === 'Won' || body.stage === 'Lost') {
      updatePayload.actualCloseDate = body.actualCloseDate || nowIso;
    }
  }

  return prisma.deal.update({
    where: { id: existing.id },
    data: updatePayload,
  });
}

export async function transitionDealStage(
  user: { id?: string; name?: string; role?: string; organizationId?: string } | undefined,
  dealId: string,
  body: { stage: string; probability?: number; lostReason?: string; notes?: string }
) {
  const prisma = getDb();
  const orgWhere = getOrgWhere(user?.organizationId);
  const orgList = typeof orgWhere === 'string' ? [orgWhere] : orgWhere.in;

  if (user && !hasOrgWideWriteAccess(user.role)) {
    const ownerCheck = await prisma.deal.findFirst({
      where: { id: dealId, organizationId: orgWhere },
      select: { id: true, ownerId: true },
    });
    if (!ownerCheck) {
      throw new AppError(404, 'Deal not found.');
    }
    assertRecordOwnership(user, ownerCheck.ownerId, 'deal');
  }

  const { stage, probability, lostReason, notes } = body;
  const nowIso = new Date().toISOString();
  const finalProb =
    typeof probability === 'number' ? probability : DEFAULT_STAGE_PROBABILITIES[stage] ?? 50;

  const nextActualCloseDate = stage === 'Won' || stage === 'Lost' ? nowIso : null;
  const shouldClearLostReason = stage === 'Won';
  const nextLostReason = stage === 'Lost' && lostReason ? lostReason : null;
  const nextNotes = stage === 'Lost' && notes ? notes : null;

  const rows = await prisma.$queryRaw<Array<Record<string, any>>>`
    UPDATE "deals"
    SET
      "stage" = ${stage},
      "probability" = ${finalProb},
      "stage_updated_at" = ${nowIso},
      "actual_close_date" = ${nextActualCloseDate},
      "lost_reason" = CASE
        WHEN ${shouldClearLostReason}::boolean THEN NULL
        WHEN ${nextLostReason}::text IS NOT NULL THEN ${nextLostReason}
        ELSE "lost_reason"
      END,
      "notes" = CASE
        WHEN ${nextNotes}::text IS NOT NULL THEN ${nextNotes}
        ELSE "notes"
      END,
      "updated_at" = NOW()
    WHERE "id" = ${dealId}
      AND "organization_id" = ANY(${orgList}::text[])
    RETURNING
      "id",
      "organization_id" AS "organizationId",
      "name",
      "company_id" AS "companyId",
      "company_name" AS "companyName",
      "contact_id" AS "contactId",
      "contact_name" AS "contactName",
      "value",
      "stage",
      "probability",
      "expected_close_date" AS "expectedCloseDate",
      "owner_id" AS "ownerId",
      "owner_name" AS "ownerName",
      "lost_reason" AS "lostReason",
      "actual_close_date" AS "actualCloseDate",
      "stage_updated_at" AS "stageUpdatedAt",
      "notes",
      "created_at" AS "createdAt",
      "updated_at" AS "updatedAt"
  `;

  const updated = rows[0];
  if (!updated) {
    throw new AppError(404, 'Deal not found.');
  }

  const description =
    stage === 'Won'
      ? `Deal ${updated.name} closed WON for ${formatINR(updated.value)}`
      : stage === 'Lost'
      ? `Deal ${updated.name} marked LOST${lostReason ? ` (${lostReason})` : ''}.`
      : `Stage progressed to ${stage} (${finalProb}% win probability).`;

  void logServerActivity({
    organizationId: updated.organizationId,
    type: 'Note',
    title: stage === 'Won' ? `Deal Closed WON: ${updated.name}` : `Deal Stage Changed: ${updated.name}`,
    description,
    performedById: user?.id || updated.ownerId,
    performedByName: user?.name || updated.ownerName,
    occurredAt: nowIso,
    relatedEntityId: updated.id,
    relatedEntityType: 'Deal',
    relatedEntityName: updated.name,
  }).catch(() => {});

  void recordNotification({
    organizationId: updated.organizationId,
    title: stage === 'Won' ? `Deal Won: ${updated.name}` : `Stage Updated: ${updated.name}`,
    detail: `${updated.companyName} • ${formatINR(updated.value)}`,
    meta: `Moved to ${stage} (${finalProb}%)`,
    to: `/deals?open=${encodeURIComponent(updated.id)}`,
    severity: stage === 'Won' || stage === 'Negotiation' ? 'high' : 'info',
  });

  void triggerMatchingWorkflows(updated.organizationId, 'deal.stage_changed', updated, user?.name);

  return updated;
}

export async function markDealLost(
  user: { id?: string; name?: string; role?: string; organizationId?: string } | undefined,
  dealId: string,
  body: { lostReason: string; notes?: string }
) {
  const prisma = getDb();
  const orgWhere = getOrgWhere(user?.organizationId);
  const orgList = typeof orgWhere === 'string' ? [orgWhere] : orgWhere.in;

  if (user && !hasOrgWideWriteAccess(user.role)) {
    const ownerCheck = await prisma.deal.findFirst({
      where: { id: dealId, organizationId: orgWhere },
      select: { id: true, ownerId: true },
    });
    if (!ownerCheck) {
      throw new AppError(404, 'Deal not found.');
    }
    assertRecordOwnership(user, ownerCheck.ownerId, 'deal');
  }

  const { lostReason, notes } = body;
  const nowIso = new Date().toISOString();
  const trimmedNotes = notes && typeof notes === 'string' && notes.trim() ? notes.trim() : null;

  const rows = await prisma.$queryRaw<Array<Record<string, any>>>`
    UPDATE "deals"
    SET
      "stage" = 'Lost',
      "probability" = 0,
      "lost_reason" = ${lostReason},
      "actual_close_date" = ${nowIso},
      "stage_updated_at" = ${nowIso},
      "notes" = CASE
        WHEN ${trimmedNotes}::text IS NOT NULL THEN ${trimmedNotes}
        ELSE "notes"
      END,
      "updated_at" = NOW()
    WHERE "id" = ${dealId}
      AND "organization_id" = ANY(${orgList}::text[])
    RETURNING
      "id",
      "organization_id" AS "organizationId",
      "name",
      "company_id" AS "companyId",
      "company_name" AS "companyName",
      "contact_id" AS "contactId",
      "contact_name" AS "contactName",
      "value",
      "stage",
      "probability",
      "expected_close_date" AS "expectedCloseDate",
      "owner_id" AS "ownerId",
      "owner_name" AS "ownerName",
      "lost_reason" AS "lostReason",
      "actual_close_date" AS "actualCloseDate",
      "stage_updated_at" AS "stageUpdatedAt",
      "notes",
      "created_at" AS "createdAt",
      "updated_at" AS "updatedAt"
  `;

  const updated = rows[0];
  if (!updated) {
    throw new AppError(404, 'Deal not found.');
  }

  void logServerActivity({
    organizationId: updated.organizationId,
    type: 'Note',
    title: `Deal Closed LOST: ${updated.name}`,
    description: `Loss Reason: ${lostReason}${notes ? ` — ${notes}` : ''}`,
    performedById: user?.id || updated.ownerId,
    performedByName: user?.name || updated.ownerName,
    occurredAt: nowIso,
    relatedEntityId: updated.id,
    relatedEntityType: 'Deal',
    relatedEntityName: updated.name,
  }).catch(() => {});

  void recordNotification({
    organizationId: updated.organizationId,
    title: `Deal Marked Lost: ${updated.name}`,
    detail: `${updated.companyName} • Reason: ${lostReason}`,
    meta: 'Closed Lost',
    to: `/deals?open=${encodeURIComponent(updated.id)}`,
    severity: 'medium',
  });

  return updated;
}

export async function deleteDeal(orgId: string | undefined, dealId: string) {
  const prisma = getDb();
  const orgWhere = getOrgWhere(orgId);
  const deleted = await prisma.deal.deleteMany({
    where: { id: dealId, organizationId: orgWhere },
  });
  if (deleted.count === 0) {
    throw new AppError(404, 'Deal not found.');
  }
  void cleanupEntityActivities(orgWhere, 'relatedDealId', dealId).catch(() => {});
}
