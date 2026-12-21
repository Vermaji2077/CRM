import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { getDb } from '../db/connection';
import { calculatePredictiveLeadScore } from '../../src/utils/leadScoring';
import { buildDateRangeQuery, getOrgWhere, logServerActivity } from '../utils/activityLogger';
import { performanceCache, normalizeOrgKey } from '../utils/performanceCache';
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

const inflightRecalcAll = new Map<string, Promise<{ count: number; leads: any[] }>>();

export function buildLeadsWhere(
  organizationId: string | undefined,
  query: Record<string, unknown>
): Prisma.LeadWhereInput {
  const { status, source, search, minScore, dateRange, startDate, endDate } = query;

  const where: Prisma.LeadWhereInput = {
    organizationId: getOrgWhere(organizationId),
    isDeleted: false,
  };

  if (status && status !== 'All') where.status = String(status);
  if (source && source !== 'All') where.source = String(source);
  if (minScore && !isNaN(Number(minScore)) && Number(minScore) > 0) {
    where.leadScore = { gte: Number(minScore) };
  }

  const dateBounds = buildDateRangeQuery(dateRange, startDate, endDate);
  if (dateBounds) {
    where.createdAt = {
      ...(dateBounds.start ? { gte: dateBounds.start } : {}),
      ...(dateBounds.end ? { lte: dateBounds.end } : {}),
    };
  }

  const searchOr = buildSearchOr(search, ['name', 'companyName', 'email', 'phone', 'title', 'location']);
  if (searchOr) where.OR = searchOr;

  return where;
}

function buildScoredLeadUpdate(lead: any, activityCount: number) {
  const effectiveTouches = Math.max(lead.engagementCount || 0, activityCount);
  const aiInsight = calculatePredictiveLeadScore({
    title: lead.title,
    companySize: lead.companySize,
    source: lead.source,
    status: lead.status,
    estimatedValue: lead.estimatedValue,
    lastContactedAt: lead.lastContactedAt,
    engagementCount: effectiveTouches,
    email: lead.email,
    phone: lead.phone,
    notes: lead.notes,
  });

  return {
    leadScore: aiInsight.score,
    aiInsight: aiInsight as unknown as Prisma.InputJsonValue,
    scoreFactors: aiInsight.factors as unknown as Prisma.InputJsonValue,
    engagementCount: effectiveTouches,
    rawInsight: aiInsight,
  };
}

export async function listLeads(orgId: string | undefined, query: Record<string, unknown>) {
  const prisma = getDb();
  const { sortBy = 'createdAt', sortOrder = 'desc' } = query;
  const where = buildLeadsWhere(orgId, query);
  const pagination = parsePaginationParams(query, 50);

  const allowedSortFields = new Set(['createdAt', 'updatedAt', 'leadScore', 'estimatedValue', 'name', 'companyName']);
  const { sortField, sortDir } = parseSortParams(sortBy, sortOrder, allowedSortFields, 'createdAt');

  const { rows, total } = await executePaginatedQuery(
    (args) =>
      prisma.lead.findMany({
        where,
        orderBy: { [sortField]: sortDir },
        ...args,
      }),
    () => prisma.lead.count({ where }),
    pagination
  );

  return { rows, meta: pagination.buildMeta(total, rows.length) };
}

export async function listLeadIds(orgId: string | undefined, query: Record<string, unknown>) {
  const prisma = getDb();
  const where = buildLeadsWhere(orgId, query);
  const pagination = parsePaginationParams(query);

  if (pagination.hasPagination) {
    const [rows, total] = await Promise.all([
      prisma.lead.findMany({
        where,
        select: { id: true },
        ...pagination.prismaArgs,
      }),
      prisma.lead.count({ where }),
    ]);
    return { ids: rows.map((r) => r.id), meta: pagination.buildMeta(total, rows.length) };
  }

  const rows = await prisma.lead.findMany({ where, select: { id: true } });
  return { ids: rows.map((r) => r.id), meta: undefined };
}

export async function getLeadById(orgId: string | undefined, leadId: string) {
  const prisma = getDb();
  const orgWhere = getOrgWhere(orgId);
  const [lead, activities] = await Promise.all([
    prisma.lead.findFirst({
      where: { id: leadId, organizationId: orgWhere, isDeleted: false },
    }),
    prisma.activity.findMany({
      where: {
        organizationId: orgWhere,
        OR: [{ relatedLeadId: leadId }, { relatedEntityId: leadId }],
      },
      orderBy: { occurredAt: 'desc' },
      take: 15,
    }),
  ]);
  if (!lead) throw new AppError(404, 'Lead not found.');

  return { ...lead, activities };
}

export async function createLead(
  user: { id?: string; name?: string; role?: string; organizationId?: string } | undefined,
  body: Record<string, any>
) {
  const prisma = getDb();
  const orgId = user?.organizationId || 'org_inbox_01';
  const id = `lead_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;

  const aiInsight = calculatePredictiveLeadScore({
    title: body.title,
    companySize: body.companySize,
    source: body.source,
    status: body.status,
    estimatedValue: body.estimatedValue,
    lastContactedAt: body.lastContactedAt || new Date().toISOString(),
    engagementCount: body.engagementCount || 0,
    email: body.email,
    phone: body.phone,
    notes: body.notes,
  });

  assertOwnerReassignmentAllowed(user, body.ownerId, undefined, 'lead');
  const resolvedOwnerId = hasOrgWideWriteAccess(user?.role)
    ? body.ownerId || user?.id || 'usr_1'
    : user?.id || 'usr_1';
  const resolvedOwnerName = hasOrgWideWriteAccess(user?.role)
    ? body.ownerName || user?.name || 'Administrator'
    : user?.name || 'Account Executive';

  const newLead = await prisma.lead.create({
    data: {
      ...(body as any),
      id,
      organizationId: orgId,
      email: String(body.email).trim().toLowerCase(),
      leadScore: aiInsight.score,
      aiInsight: aiInsight as unknown as Prisma.InputJsonValue,
      scoreFactors: aiInsight.factors as unknown as Prisma.InputJsonValue,
      ownerId: resolvedOwnerId,
      ownerName: resolvedOwnerName,
    },
  });

  void logServerActivity({
    organizationId: orgId,
    type: 'Note',
    title: `New Lead Created: ${newLead.name}`,
    description: `Captured prospect from ${newLead.companyName} via ${newLead.source} (AI Score: ${aiInsight.score}/100).`,
    performedById: user?.id || newLead.ownerId,
    performedByName: user?.name || newLead.ownerName,
    relatedLeadId: newLead.id,
    relatedLeadName: newLead.name,
    relatedEntityId: newLead.id,
    relatedEntityType: 'Lead',
    relatedEntityName: newLead.name,
  }).catch(() => {});

  void recordNotification({
    organizationId: orgId,
    title: aiInsight.score >= 75 ? `High-Intent Lead: ${newLead.name}` : `New Lead Captured: ${newLead.name}`,
    detail: `${newLead.companyName} • Score ${aiInsight.score}/100`,
    meta: `Source: ${newLead.source}`,
    to: `/leads?open=${encodeURIComponent(newLead.id)}`,
    severity: aiInsight.score >= 75 ? 'high' : 'info',
  });

  void triggerMatchingWorkflows(orgId, 'lead.created', newLead, user?.name);
  if (aiInsight.score >= 75) {
    void triggerMatchingWorkflows(orgId, 'lead.high_score', newLead, user?.name);
  }

  return newLead;
}

export async function updateLead(
  orgId: string | undefined,
  leadId: string,
  body: Record<string, any>,
  actor?: { id?: string; role?: string }
) {
  const prisma = getDb();
  const orgWhere = getOrgWhere(orgId);
  const existing = await prisma.lead.findFirst({
    where: { id: leadId, organizationId: orgWhere, isDeleted: false },
    select: {
      id: true,
      ownerId: true,
      title: true,
      companySize: true,
      source: true,
      status: true,
      estimatedValue: true,
      lastContactedAt: true,
      engagementCount: true,
      email: true,
      phone: true,
      notes: true,
    },
  });
  if (!existing) throw new AppError(404, 'Lead not found.');

  if (actor) {
    assertRecordOwnership(actor, existing.ownerId, 'lead');
    assertOwnerReassignmentAllowed(actor, body.ownerId, existing.ownerId, 'lead');
  }

  const merged: any = { ...existing, ...body };
  const aiInsight = calculatePredictiveLeadScore({
    title: merged.title ?? undefined,
    companySize: merged.companySize ?? undefined,
    source: merged.source,
    status: merged.status,
    estimatedValue: merged.estimatedValue,
    lastContactedAt: merged.lastContactedAt ?? undefined,
    engagementCount: merged.engagementCount ?? 0,
    email: merged.email,
    phone: merged.phone,
    notes: merged.notes ?? undefined,
  });

  const updateData: Record<string, any> = {
    ...body,
    leadScore: aiInsight.score,
    aiInsight: aiInsight as unknown as Prisma.InputJsonValue,
    scoreFactors: aiInsight.factors as unknown as Prisma.InputJsonValue,
  };
  if (typeof updateData.email === 'string') {
    updateData.email = updateData.email.trim().toLowerCase();
  }

  return prisma.lead.update({ where: { id: existing.id }, data: updateData });
}

export async function recalculateAllLeads(orgId: string | undefined) {
  const prisma = getDb();
  const orgKey = normalizeOrgKey(orgId);
  const orgWhere = getOrgWhere(orgId);

  let pending = inflightRecalcAll.get(orgKey);
  if (!pending) {
    pending = (async () => {
      const [activeLeads, relatedActivities] = await Promise.all([
        prisma.lead.findMany({
          where: { organizationId: orgWhere, isDeleted: false },
        }),
        prisma.activity.findMany({
          where: {
            organizationId: orgWhere,
            OR: [{ relatedLeadId: { not: null } }, { relatedEntityId: { not: null } }],
          },
          select: { relatedLeadId: true, relatedEntityId: true },
        }),
      ]);

      if (activeLeads.length === 0) {
        return { count: 0, leads: [] };
      }

      const leadIds = new Set(activeLeads.map((lead) => lead.id));
      const activityCounts = new Map<string, number>();
      for (const act of relatedActivities) {
        const targetId = act.relatedLeadId || act.relatedEntityId;
        if (targetId && leadIds.has(targetId)) {
          activityCounts.set(targetId, (activityCounts.get(targetId) || 0) + 1);
        }
        if (act.relatedEntityId && act.relatedEntityId !== act.relatedLeadId && leadIds.has(act.relatedEntityId)) {
          activityCounts.set(act.relatedEntityId, (activityCounts.get(act.relatedEntityId) || 0) + 1);
        }
      }

      const leadById = new Map(activeLeads.map((l) => [l.id, l]));
      const scoredUpdates = activeLeads.map((lead) => {
        const scored = buildScoredLeadUpdate(lead, activityCounts.get(lead.id) || 0);
        return {
          id: lead.id,
          leadScore: scored.leadScore,
          aiInsight: scored.aiInsight,
          scoreFactors: scored.scoreFactors,
          engagementCount: scored.engagementCount,
        };
      });

      const changedUpdates = scoredUpdates.filter((u) => {
        const orig = leadById.get(u.id);
        return !orig || orig.leadScore !== u.leadScore || orig.engagementCount !== u.engagementCount;
      });

      if (changedUpdates.length > 0) {
        const payloadJson = JSON.stringify(changedUpdates);
        await prisma.$executeRaw`
          UPDATE "leads" AS l
          SET
            "lead_score" = v."leadScore",
            "ai_insight" = v."aiInsight",
            "score_factors" = v."scoreFactors",
            "engagement_count" = v."engagementCount",
            "updated_at" = NOW()
          FROM jsonb_to_recordset(${payloadJson}::jsonb) AS v(
            "id" text,
            "leadScore" integer,
            "aiInsight" jsonb,
            "scoreFactors" jsonb,
            "engagementCount" integer
          )
          WHERE l."id" = v."id"
        `;
        performanceCache.invalidateOrg(orgKey);
      }

      const changedMap = new Map(changedUpdates.map((u) => [u.id, u]));
      const nowDate = new Date();
      const updatedLeads = activeLeads.map((lead) => {
        const patch = changedMap.get(lead.id);
        return patch ? { ...lead, ...patch, updatedAt: nowDate } : lead;
      });

      return { count: updatedLeads.length, leads: updatedLeads };
    })().finally(() => {
      inflightRecalcAll.delete(orgKey);
    });
    inflightRecalcAll.set(orgKey, pending);
  }

  return pending;
}

export async function recalculateSingleLead(orgId: string | undefined, leadId: string) {
  const prisma = getDb();
  const orgWhere = getOrgWhere(orgId);
  const [lead, activityCount] = await Promise.all([
    prisma.lead.findFirst({
      where: { id: leadId, organizationId: orgWhere, isDeleted: false },
    }),
    prisma.activity.count({
      where: {
        organizationId: orgWhere,
        OR: [{ relatedLeadId: leadId }, { relatedEntityId: leadId }],
      },
    }),
  ]);
  if (!lead) throw new AppError(404, 'Lead not found.');

  const { rawInsight, ...dbFields } = buildScoredLeadUpdate(lead, activityCount);
  const updated = await prisma.lead.update({ where: { id: lead.id }, data: dbFields });
  return { updated, rawInsight };
}

export async function convertLead(
  user: { id?: string; name?: string; organizationId?: string } | undefined,
  leadId: string,
  body: {
    createDeal?: boolean;
    dealName?: string;
    dealValue?: number;
    dealStage?: string;
    closeDate?: string;
  }
) {
  const prisma = getDb();
  const orgId = user?.organizationId || 'org_inbox_01';
  const orgWhere = getOrgWhere(orgId);
  const orgList = typeof orgWhere === 'string' ? [orgWhere] : orgWhere.in;

  const { createDeal = true, dealName, dealValue, dealStage = 'Qualified', closeDate } = body || {};
  const shouldCreateDeal = createDeal !== false;
  const stageProb =
    dealStage === 'Won'
      ? 100
      : dealStage === 'Negotiation'
      ? 75
      : dealStage === 'Proposal'
      ? 60
      : dealStage === 'Qualified'
      ? 30
      : dealStage === 'Lost'
      ? 0
      : 10;
  const nowMs = Date.now();
  const newCompId = `comp_${nowMs}_${crypto.randomUUID().slice(0, 8)}`;
  const newContactId = `cnt_${nowMs}_${crypto.randomUUID().slice(0, 8)}`;
  const newDealId = `deal_${nowMs}_${crypto.randomUUID().slice(0, 8)}`;
  const fallbackOwnerId = user?.id || 'usr_1';
  const fallbackOwnerName = user?.name || 'Account Executive';
  const defaultCloseDate = closeDate || new Date(nowMs + 30 * 86400000).toISOString().split('T')[0];
  const explicitDealValue = typeof dealValue === 'number' ? dealValue : null;
  const explicitDealName = dealName || null;

  const rows = await prisma.$queryRaw<
    Array<{
      foundId: string | null;
      priorStatus: string | null;
      leadJson: any;
      updatedLeadJson: any;
      companyJson: any;
      contactJson: any;
      dealJson: any;
    }>
  >`
    WITH target_lead AS (
      SELECT *
      FROM "leads"
      WHERE "id" = ${leadId}
        AND "organization_id" = ANY(${orgList}::text[])
        AND "is_deleted" = false
      LIMIT 1
      FOR UPDATE
    ),
    claimed AS (
      SELECT *
      FROM target_lead
      WHERE "status" <> 'Converted'
    ),
    existing_company AS (
      SELECT c.*
      FROM "companies" c
      JOIN claimed cl ON TRUE
      WHERE c."organization_id" = ANY(${orgList}::text[])
        AND LOWER(c."name") = LOWER(BTRIM(cl."company_name"))
      LIMIT 1
    ),
    inserted_company AS (
      INSERT INTO "companies" (
        "id", "organization_id", "name", "industry", "website", "phone", "email",
        "location", "employees", "owner_id", "owner_name", "status", "notes", "created_at", "updated_at"
      )
      SELECT
        ${newCompId},
        cl."organization_id",
        cl."company_name",
        'Enterprise Software & Cloud',
        'https://' || REGEXP_REPLACE(LOWER(cl."company_name"), '[^a-z0-9]', '', 'g') || '.com',
        cl."phone",
        cl."email",
        COALESCE(NULLIF(cl."location", ''), 'Bengaluru, Karnataka'),
        COALESCE(NULLIF(cl."company_size", ''), '100-499'),
        COALESCE(NULLIF(cl."owner_id", ''), ${fallbackOwnerId}),
        COALESCE(NULLIF(cl."owner_name", ''), ${fallbackOwnerName}),
        'Prospect',
        'Created via 1-click lead conversion from ' || cl."name" || '.',
        NOW(),
        NOW()
      FROM claimed cl
      WHERE NOT EXISTS (SELECT 1 FROM existing_company)
      RETURNING *
    ),
    target_company AS (
      SELECT * FROM existing_company
      UNION ALL
      SELECT * FROM inserted_company
      LIMIT 1
    ),
    inserted_contact AS (
      INSERT INTO "contacts" (
        "id", "organization_id", "name", "email", "phone", "company_id", "company_name",
        "job_title", "location", "owner_id", "owner_name", "status", "notes", "created_at", "updated_at"
      )
      SELECT
        ${newContactId},
        cl."organization_id",
        cl."name",
        cl."email",
        cl."phone",
        tc."id",
        tc."name",
        COALESCE(NULLIF(cl."title", ''), 'Decision Maker'),
        COALESCE(NULLIF(cl."location", ''), 'India'),
        COALESCE(NULLIF(cl."owner_id", ''), ${fallbackOwnerId}),
        COALESCE(NULLIF(cl."owner_name", ''), ${fallbackOwnerName}),
        'Active',
        'Converted from lead "' || cl."name" || '" (AI Score: ' || cl."lead_score" || '/100). Lead Notes: ' || COALESCE(NULLIF(cl."notes", ''), 'None'),
        NOW(),
        NOW()
      FROM claimed cl
      JOIN target_company tc ON TRUE
      RETURNING *
    ),
    inserted_deal AS (
      INSERT INTO "deals" (
        "id", "organization_id", "name", "company_id", "company_name", "contact_id", "contact_name",
        "value", "stage", "probability", "expected_close_date", "owner_id", "owner_name", "created_at", "updated_at"
      )
      SELECT
        ${newDealId},
        cl."organization_id",
        COALESCE(${explicitDealName}::text, tc."name" || ' - Opportunity'),
        tc."id",
        tc."name",
        ic."id",
        cl."name",
        COALESCE(${explicitDealValue}::double precision, NULLIF(cl."estimated_value", 0), 500000)::double precision,
        ${dealStage},
        ${stageProb},
        ${defaultCloseDate},
        COALESCE(NULLIF(cl."owner_id", ''), ${fallbackOwnerId}),
        COALESCE(NULLIF(cl."owner_name", ''), ${fallbackOwnerName}),
        NOW(),
        NOW()
      FROM claimed cl
      JOIN target_company tc ON TRUE
      JOIN inserted_contact ic ON TRUE
      WHERE ${shouldCreateDeal}::boolean
      RETURNING *
    ),
    updated_lead AS (
      UPDATE "leads" l
      SET
        "status" = 'Converted',
        "converted_contact_id" = ic."id",
        "converted_company_id" = tc."id",
        "converted_deal_id" = (SELECT d."id" FROM inserted_deal d LIMIT 1),
        "updated_at" = NOW()
      FROM inserted_contact ic, target_company tc
      WHERE l."id" = (SELECT cl."id" FROM claimed cl LIMIT 1)
      RETURNING l.*
    )
    SELECT
      (SELECT tl."id" FROM target_lead tl LIMIT 1) AS "foundId",
      (SELECT tl."status" FROM target_lead tl LIMIT 1) AS "priorStatus",
      (SELECT json_build_object(
        'id', tl."id",
        'organizationId', tl."organization_id",
        'name', tl."name",
        'companyName', tl."company_name",
        'email', tl."email",
        'phone', tl."phone",
        'title', tl."title",
        'location', tl."location",
        'companySize', tl."company_size",
        'ownerId', tl."owner_id",
        'ownerName', tl."owner_name",
        'status', tl."status",
        'leadScore', tl."lead_score",
        'notes', tl."notes",
        'estimatedValue', tl."estimated_value"
      ) FROM target_lead tl LIMIT 1) AS "leadJson",
      (SELECT json_build_object(
        'id', ul."id",
        'organizationId', ul."organization_id",
        'name', ul."name",
        'companyName', ul."company_name",
        'email', ul."email",
        'phone', ul."phone",
        'source', ul."source",
        'status', ul."status",
        'leadScore', ul."lead_score",
        'aiInsight', ul."ai_insight",
        'scoreFactors', ul."score_factors",
        'companySize', ul."company_size",
        'engagementCount', ul."engagement_count",
        'lastContactedAt', ul."last_contacted_at",
        'isDeleted', ul."is_deleted",
        'ownerId', ul."owner_id",
        'ownerName', ul."owner_name",
        'estimatedValue', ul."estimated_value",
        'title', ul."title",
        'location', ul."location",
        'notes', ul."notes",
        'convertedContactId', ul."converted_contact_id",
        'convertedCompanyId', ul."converted_company_id",
        'convertedDealId', ul."converted_deal_id",
        'createdAt', ul."created_at",
        'updatedAt', ul."updated_at"
      ) FROM updated_lead ul LIMIT 1) AS "updatedLeadJson",
      (SELECT json_build_object(
        'id', tc."id",
        'organizationId', tc."organization_id",
        'name', tc."name",
        'industry', tc."industry",
        'website', tc."website",
        'phone', tc."phone",
        'email', tc."email",
        'location', tc."location",
        'employees', tc."employees",
        'annualRevenue', tc."annual_revenue",
        'status', tc."status",
        'ownerId', tc."owner_id",
        'ownerName', tc."owner_name",
        'notes', tc."notes",
        'createdAt', tc."created_at",
        'updatedAt', tc."updated_at"
      ) FROM target_company tc LIMIT 1) AS "companyJson",
      (SELECT json_build_object(
        'id', ic."id",
        'organizationId', ic."organization_id",
        'name', ic."name",
        'email', ic."email",
        'phone', ic."phone",
        'companyId', ic."company_id",
        'companyName', ic."company_name",
        'jobTitle', ic."job_title",
        'status', ic."status",
        'location', ic."location",
        'ownerId', ic."owner_id",
        'ownerName', ic."owner_name",
        'notes', ic."notes",
        'createdAt', ic."created_at",
        'updatedAt', ic."updated_at"
      ) FROM inserted_contact ic LIMIT 1) AS "contactJson",
      (SELECT json_build_object(
        'id', idl."id",
        'organizationId', idl."organization_id",
        'name', idl."name",
        'companyId', idl."company_id",
        'companyName', idl."company_name",
        'contactId', idl."contact_id",
        'contactName', idl."contact_name",
        'value', idl."value",
        'stage', idl."stage",
        'probability', idl."probability",
        'expectedCloseDate', idl."expected_close_date",
        'ownerId', idl."owner_id",
        'ownerName', idl."owner_name",
        'createdAt', idl."created_at",
        'updatedAt', idl."updated_at"
      ) FROM inserted_deal idl LIMIT 1) AS "dealJson"
  `;

  const row = rows[0];
  if (!row?.foundId || !row.leadJson) {
    throw new AppError(404, 'Lead not found.');
  }
  if (row.priorStatus === 'Converted' || !row.updatedLeadJson) {
    throw new AppError(400, 'This lead has already been converted.');
  }

  const lead = row.leadJson;
  const result = {
    lead: row.updatedLeadJson,
    contact: row.contactJson,
    company: row.companyJson,
    deal: row.dealJson || null,
  };

  const actorName = user?.name || lead.ownerName || 'Administrator';
  void logServerActivity({
    organizationId: orgId,
    type: 'Note',
    title: result.deal ? `Lead converted to Deal by ${actorName}` : `Lead converted to Contact by ${actorName}`,
    description: `Converted prospect ${lead.name} (${result.company.name}) into permanent Contact${
      result.deal
        ? ` and ${result.deal.stage} Deal "${result.deal.name}" (₹${result.deal.value.toLocaleString('en-IN')})`
        : ''
    }.`,
    performedById: user?.id || lead.ownerId || 'usr_1',
    performedByName: actorName,
    occurredAt: new Date().toISOString(),
    relatedEntityId: lead.id,
    relatedEntityType: 'Lead',
    relatedEntityName: lead.name,
  }).catch(() => {});

  void recordNotification({
    organizationId: orgId,
    title: `Lead Converted: ${lead.name}`,
    detail: `${result.company.name}${result.deal ? ` • Deal: ${result.deal.name}` : ''}`,
    meta: result.deal ? 'Converted to Contact & Deal' : 'Converted to Contact',
    to: result.deal
      ? `/deals?open=${encodeURIComponent(result.deal.id)}`
      : `/contacts?open=${encodeURIComponent(result.contact.id)}`,
    severity: result.deal ? 'medium' : 'info',
  });

  return { lead, result };
}

export async function deleteLead(orgId: string | undefined, leadId: string, hard: boolean) {
  const prisma = getDb();
  const orgWhere = getOrgWhere(orgId);

  if (hard) {
    const deleted = await prisma.lead.deleteMany({
      where: { id: leadId, organizationId: orgWhere },
    });
    if (deleted.count === 0) throw new AppError(404, 'Lead not found.');
    void cleanupEntityActivities(orgWhere, 'relatedLeadId', leadId).catch(() => {});
  } else {
    const updated = await prisma.lead.updateMany({
      where: { id: leadId, organizationId: orgWhere, isDeleted: false },
      data: { isDeleted: true },
    });
    if (updated.count === 0) throw new AppError(404, 'Lead not found.');
  }
}
